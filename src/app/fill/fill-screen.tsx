"use client";

import { Copy, RefreshCw, Sparkles } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { toast, toastResult } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { SelectControl } from "@/components/ui/select";
import { useJob } from "@/hooks/use-job";
import { cn } from "@/lib/cn";
import { copyText } from "@/lib/copy-text";
import type { DraftAnswer } from "@/lib/form-filler/answers-job";
import { readyToAutoFill } from "@/lib/form-filler/auto";
import type { FillContext } from "@/lib/form-filler/context";
import { planFill, type PlannedField } from "@/lib/form-filler/match";
import { forbiddenFillHost, originHost } from "@/lib/form-filler/origin";
import { mergePrepared } from "@/lib/form-filler/prepared";
import { BOOKMARKLET_BUILD, PROTOCOL, PROTOCOL_VERSION, type DossierMessage, type FillFile } from "@/lib/form-filler/types";
import { buildFill, fileNameFrom, isLeftAlone, readPageMessage, rowValue, type FilledMessage, type FormMessage, type RowEdit } from "@/lib/form-filler/window";

import { claimAutoFill, draftFormAnswers, keepFormAnswers, loadFill, noteFormFilled } from "./actions";
import { AnswerList, FieldRows } from "./field-rows";

const never = () => () => {};
/** How often, and how many times, the window says hello until the page answers. */
const HELLO_MS = 1000;
const HELLOS = 5;
const MAX_DRAFTS = 10;
/** How long the page may take to say what it filled: modern lists open one at a time. */
const FILL_WAIT_MS = 60_000;

type Outcome = { filled: number; /** Filled, with something to check in it. */ check: { label: string; why: string }[]; failed: { label: string; why: string }[] };

type Planned = { plan: PlannedField[]; edits: Record<string, RowEdit>; unmatched: number; notes: Record<string, string> };
const NOTHING: Planned = { plan: [], edits: {}, unmatched: 0, notes: {} };

/** What goes in each field: Dossier's plan, with the answers prepared for this application on it. */
const planned = (form: FormMessage, context: FillContext): Planned => mergePrepared(form.fields, planFill(form.fields, context.answers, form.page.lang), context.prepared);

/** The fields an AI draft can answer and nothing does yet: questions in words, or from a list. */
const toDraft = (form: FormMessage, { plan, edits }: Pick<Planned, "plan" | "edits">) =>
  plan.filter((row, index) => {
    if (isLeftAlone(row) || row.status === "skip" || rowValue(row, edits[row.id])) return false;
    if (row.draftable) return true;
    const field = form.fields[index];
    return field.options.length > 0 && field.kind !== "checkboxes" && (row.classification.type === "unknown" || row.classification.type === "skillYears");
  });

/**
 * (Xperia fork) The /fill window. Linked to a career site's page by the
 * bookmarklet, it lists the page's fields with Dossier's answers, lets the
 * user change any of them or draft the questions with AI, and on Fill sends
 * them to that page's origin only. An application validated in the queue
 * fills by itself, once, when the server says the page is its own form
 * (auto.ts) and nothing in it changed. Without a page, with a bookmarklet
 * that isn't this install's, or on a site that forbids it, it only offers the
 * answers to copy.
 */
export function FillScreen({ from }: { from: string | null }) {
  const hasOpener = useSyncExternalStore(never, () => Boolean(window.opener), () => false);
  const linkable = Boolean(from) && hasOpener;
  const host = from ? originHost(from) : "";
  const forbidden = host !== "" && forbiddenFillHost(host);

  const [form, setForm] = useState<FormMessage | null>(null);
  const [context, setContext] = useState<FillContext | null>(null);
  const [loading, setLoading] = useState(false);
  const [edits, setEdits] = useState<Record<string, RowEdit>>({});
  const [missing, setMissing] = useState<Record<string, string>>({});
  const [attach, setAttach] = useState({ resume: true, letter: true });
  const [note, setNote] = useState(true);
  const [keepAnswers, setKeepAnswers] = useState(false);
  const [filling, setFilling] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [draftJob, setDraftJob] = useState<string | null>(null);
  /** Whether the running draft keeps the form with the application: then what it prepared comes from there, encrypted. */
  const draftKept = useRef(false);
  /** The application the user chose in this window, rather than the page's address or title. */
  const chosenHere = useRef<string | null>(null);
  /** Whether this fill started by itself. */
  const [auto, setAuto] = useState(false);
  const [kept, setKept] = useState(false);

  const merged = useMemo(() => (form && context ? planned(form, context) : NOTHING), [form, context]);
  const { plan } = merged;
  // The prepared answers, under what's changed here.
  const allEdits = useMemo(() => ({ ...merged.edits, ...edits }), [merged, edits]);

  const load = async (request: Parameters<typeof loadFill>[0]): Promise<FillContext | null> => {
    setLoading(true);
    const result = await loadFill(request);
    setLoading(false);
    if (!result.ok) {
      toast(result.error);
      return null;
    }
    setContext(result.data);
    setEdits({});
    setMissing({});
    return result.data;
  };

  /** The documents the last Fill attached, for the note. */
  const sentFiles = useRef<("resume" | "letter")[]>([]);
  /** (Xperia fork) The file fields it couldn't attach to, so the outcome says so after the toast is gone. */
  const missedFiles = useRef<{ id: string; why: string }[]>([]);

  /** Drafts what's left with AI; `first` is the window's own try, with nothing to say when it can't. */
  const draft = async (form: FormMessage, context: FillContext, rows: readonly PlannedField[], first = false) => {
    const fieldsById = new Map(form.fields.map((field) => [field.id, field]));
    const asked = rows.slice(0, MAX_DRAFTS).flatMap((row) => {
      const field = fieldsById.get(row.id)!;
      const label = (field.label || field.placeholder || field.name).trim().slice(0, 500);
      return label ? [{ id: row.id, label, description: field.description.slice(0, 500), options: field.options, maxLength: field.maxLength && field.maxLength <= 4000 ? field.maxLength : null }] : [];
    });
    if (asked.length === 0) return;
    const result = await draftFormAnswers({
      applicationId: context.applicationId,
      profileId: context.applicationId ? null : context.profileId,
      lang: form.page.lang,
      questions: asked,
      // Its fields and answers stay with the application, for the next time: from its own form's site, or once the user chose it here.
      ...(context.linked && context.applicationId ? { form, origin: from, chosen: chosenHere.current === context.applicationId } : {}),
      auto: first,
    });
    if (result.ok) {
      draftKept.current = result.data.kept;
      setDraftJob(result.data.jobId);
    } else if (!first) toast(result.error);
  };

  const fill = async (form: FormMessage, context: FillContext, plan: readonly PlannedField[], edits: Readonly<Record<string, RowEdit>>) => {
    if (!context.linked || !from || forbidden) return;
    const page = window.opener as Window | null;
    if (!page || page.closed) return toast("The page's window is gone. Click the bookmarklet on it again.");
    setFilling(true);
    setOutcome(null);
    const { values, files: wanted, unanswered } = buildFill(form.fields, plan, edits, attach);
    const files: FillFile[] = [];
    sentFiles.current = [];
    missedFiles.current = [];
    for (const { id, doc } of wanted) {
      const what = doc === "resume" ? "tailored resume" : "cover letter";
      try {
        const response = await fetch(`/api/pdf?doc=${doc}&application=${encodeURIComponent(context.applicationId ?? "")}`);
        if (!response.ok) throw new Error(what);
        files.push({ id, name: fileNameFrom(response.headers.get("content-disposition"), `${doc}.pdf`), type: "application/pdf", data: await response.arrayBuffer(), review: false });
        sentFiles.current.push(doc);
      } catch {
        const why = `The ${what}'s PDF couldn't be made: attach it yourself.`;
        missedFiles.current.push({ id, why });
        toast(why);
      }
    }
    page.postMessage({ p: PROTOCOL, v: PROTOCOL_VERSION, type: "fill", values, files, unanswered } satisfies DossierMessage, from);
    // The page answers with what it filled; if it doesn't (it navigated away), don't wait forever.
    setTimeout(() => setFilling(false), FILL_WAIT_MS);
  };

  /** What the window does on its own, once each: fill a form validated in the queue, or draft what one only the browser can read still needs. */
  const tried = useRef({ draft: false });
  const onItsOwn = async (form: FormMessage, context: FillContext, wanted: boolean) => {
    if (!context.linked || !context.applicationId || forbidden) return;
    const ready = planned(form, context);
    // An older bookmarklet can't hold back a form that submits itself while it's filled.
    if (context.autoFill === "auto" && (form.build ?? 1) >= BOOKMARKLET_BUILD && readyToAutoFill(form.fields, ready.plan, ready.edits, ready.unmatched)) {
      const claim = await claimAutoFill({ applicationId: context.applicationId });
      if (!claim.ok || !claim.data.claimed) return;
      setAuto(true);
      return fill(form, context, ready.plan, ready.edits);
    }
    if (!wanted || context.prepared.length > 0 || tried.current.draft) return;
    tried.current.draft = true;
    await draft(form, context, toDraft(form, ready), true);
  };

  // What the page says, heard by the latest render's handlers.
  const handlers = useRef({ form: (message: FormMessage) => void message, filled: (message: FilledMessage) => void message });
  useLayoutEffect(() => {
    handlers.current = {
      form: (message) => {
        setForm(message);
        setOutcome(null);
        setKept(false);
        void load({ key: message.key, origin: from, page: { url: message.page.url, title: message.page.title }, applicationId: context?.applicationId ?? undefined, profileId: context?.profileId ?? null }).then((loaded) => {
          if (loaded) return onItsOwn(message, loaded, loaded.approved);
        });
      },
      filled: (message) => {
        setFilling(false);
        const refused = message.results.filter((result) => !result.ok).map((result) => ({ label: labelOf(form, result.id), why: result.why ?? "It didn't take the value." }));
        const filled = message.results.length - refused.length;
        const failed = [...refused, ...missedFiles.current.map(({ id, why }) => ({ label: labelOf(form, id), why }))];
        const check = message.results.filter((result) => result.ok && result.why).map((result) => ({ label: labelOf(form, result.id), why: result.why! }));
        setOutcome({ filled, check, failed });
        if (context?.applicationId) {
          const answers = note && keepAnswers
            ? plan
                .flatMap((row) => {
                  const value = rowValue(row, allEdits[row.id]);
                  return row.draftable && value?.value ? [{ question: labelOf(form, row.id).slice(0, 500), answer: value.value.slice(0, 4000) }] : [];
                })
                .slice(0, 40)
            : [];
          const review = plan.filter((row) => row.status === "empty" || row.status === "review").length;
          void noteFormFilled({ applicationId: context.applicationId, host, filled, review, attached: sentFiles.current, answers, note }).then(toastResult);
        }
      },
    };
  });

  // The link to the page: hello until it answers with its form, then its messages, from its origin only.
  useEffect(() => {
    if (!from || !hasOpener) return;
    const page = window.opener as Window;
    let heard = false;
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== from || event.source !== page) return;
      const message = readPageMessage(event.data);
      if (!message) return;
      heard = true;
      if (message.type === "form") handlers.current.form(message);
      else handlers.current.filled(message);
    };
    window.addEventListener("message", onMessage);
    const hello = () => page.postMessage({ p: PROTOCOL, v: PROTOCOL_VERSION, type: "hello" } satisfies DossierMessage, from);
    hello();
    let count = 1;
    const timer = setInterval(() => {
      if (heard || count >= HELLOS) return clearInterval(timer);
      count++;
      hello();
    }, HELLO_MS);
    return () => {
      clearInterval(timer);
      window.removeEventListener("message", onMessage);
    };
  }, [from, hasOpener]);

  // Without a page, the answers to copy.
  useEffect(() => {
    if (!linkable) void loadFill({ key: null, origin: null, page: null, applicationId: undefined, profileId: null }).then((result) => (result.ok ? setContext(result.data) : toast(result.error)));
  }, [linkable]);

  const draftJobState = useJob<{ answers: DraftAnswer[] }>(draftJob, 0, (job) => {
    if (job.status === "FAILED") {
      toast(job.error ?? "Drafting didn't work. Try again.");
      setDraftJob(null);
    }
    if (job.status === "DONE" && job.result) {
      const drafts = job.result.answers;
      // Kept with the application: what the user remembered is there, encrypted, and not in the job's result.
      if (draftKept.current && form && context?.applicationId) {
        void loadFill({ key: form.key, origin: from, page: { url: form.page.url, title: form.page.title }, applicationId: context.applicationId, profileId: context.profileId }).then((result) => {
          if (result.ok) setContext(result.data);
        });
      }
      // What the user wrote while it was drafting stays.
      setEdits((current) => ({ ...Object.fromEntries(drafts.filter((draft) => draft.text).map((draft) => [draft.id, { value: draft.text, by: "ai" as const }])), ...current }));
      // And what each says: what's missing for one it couldn't answer, what to check in one it drafted.
      setMissing((current) => ({ ...current, ...Object.fromEntries(drafts.filter((draft) => !draft.text || draft.missing).map((draft) => [draft.id, draft.missing || "Your profile doesn't say enough to answer this."])) }));
      const empty = drafts.filter((draft) => !draft.text).length;
      toast(empty > 0 ? `Drafted ${drafts.length - empty}. ${empty} need${empty === 1 ? "s" : ""} something your profile doesn't say.` : "Drafted. Read each answer before you fill.");
      setDraftJob(null);
    }
  });
  const drafting = draftJob !== null;

  const questions = form ? toDraft(form, { plan, edits: allEdits }) : [];

  const rescan = () => {
    const page = window.opener as Window | null;
    if (!from || !page || page.closed) return toast("The page's window is gone. Click the bookmarklet on it again.");
    page.postMessage({ p: PROTOCOL, v: PROTOCOL_VERSION, type: "rescan" } satisfies DossierMessage, from);
  };

  const chooseApplication = (value: string) => {
    setAuto(false);
    chosenHere.current = value || null;
    void load({ key: form?.key ?? null, origin: form ? from : null, page: form ? { url: form.page.url, title: form.page.title } : null, applicationId: value || null, profileId: context?.profileId ?? null }).then((loaded) => {
      // Chosen here, not validated in the queue: it never fills by itself, but its answers can be drafted.
      if (loaded && form) return onItsOwn(form, { ...loaded, autoFill: "ask" }, true);
    });
  };
  const chooseProfile = (value: string) => void load({ key: form?.key ?? null, origin: null, page: null, applicationId: null, profileId: value });

  const application = context?.applications.find((entry) => entry.id === context.applicationId) ?? null;
  const canFill = Boolean(context?.linked) && !forbidden;
  const written = form ? writtenHere(form, plan, edits) : [];
  const remember = async (scope: "company" | "all") => {
    if (!context?.applicationId) return;
    if (toastResult(await keepFormAnswers({ applicationId: context.applicationId, scope, answers: written })).ok) setKept(true);
  };
  const fileRows = plan.filter((row) => row.classification.type === "answer" && (row.classification.key === "resumeFile" || row.classification.key === "coverLetterFile"));

  return (
    <div className="mx-auto flex max-w-[720px] flex-col gap-5 px-5 py-6">
      <header className="flex flex-col gap-1.5">
        <h1 className="font-serif text-title">{linkable ? `Fill the form on ${host}` : "Your answers for application forms"}</h1>
        {!linkable ? (
          <p className="text-meta text-muted">
            This window isn’t linked to a page. To fill a form, click <strong>Fill with Dossier</strong> in your bookmarks on the career site; you’ll find the bookmarklet in Form filler. Meanwhile, copy your answers from here.
          </p>
        ) : !form ? (
          <p className="text-meta text-muted" role="status">
            Waiting for the page… If nothing happens, click the bookmarklet on the page again.
          </p>
        ) : forbidden ? (
          <p className="rounded-control border border-warning-line bg-warning-surface px-3 py-2 text-meta text-warning" role="alert">
            {host} doesn’t allow filling its forms automatically, so this window only gives you your answers to copy.
          </p>
        ) : context && !context.linked ? (
          <p className="rounded-control border border-warning-line bg-warning-surface px-3 py-2 text-meta text-warning" role="alert">
            {host} asked for your answers with a bookmarklet that isn’t this Dossier’s current one, so this window won’t fill its form. If it was yours, get the new one in Form filler. You can still copy answers below.
          </p>
        ) : (
          <p className="text-meta text-muted">
            {auto
              ? `You validated this application in Ready to validate, so Dossier ${outcome ? "filled" : "is filling"} its form on ${host}. Go over it there, then send it yourself.`
              : `${host} asked Dossier to fill its form (${form.fields.length} field${form.fields.length === 1 ? "" : "s"}). Check what goes where, change anything, then click Fill. Dossier never submits the form: you do. Some sites upload a resume as soon as it’s attached, before you send anything.`}
          </p>
        )}
        {form && context?.linked && (form.build ?? 1) < BOOKMARKLET_BUILD && (
          <p role="note" className="rounded-control border border-warning-line bg-warning-surface px-3 py-2 text-meta text-warning">
            Your bookmarklet is an older one. It still works, but it misses some lists and never fills by itself. Get the new bookmarklet in Form filler.
          </p>
        )}
        {form && context?.autoFill === "auto" && !auto && !loading && !forbidden && (form.build ?? 1) >= BOOKMARKLET_BUILD && !readyToAutoFill(form.fields, plan, merged.edits, merged.unmatched) && (
          <p role="note" className="rounded-control border border-warning-line bg-warning-surface px-3 py-2 text-meta text-warning">
            This form isn’t quite the one you validated, or something required is still missing, so Dossier waits for you: check it, then click Fill.
          </p>
        )}
      </header>

      {context && (
        <section className="flex flex-col gap-3 rounded-panel border border-line-card bg-card p-4">
          <label className="flex flex-col gap-1.5 text-label font-medium">
            Application
            <SelectControl className="h-9 w-full rounded-control border border-line-input bg-input text-field" value={context.applicationId ?? ""} disabled={loading} onChange={(event) => chooseApplication(event.target.value)}>
              <option value="">None: my profile only</option>
              {context.applications.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {[entry.company, entry.role].filter(Boolean).join(" — ") || "Untitled application"}
                </option>
              ))}
            </SelectControl>
          </label>
          {!application && context.profiles.length > 1 && (
            <label className="flex flex-col gap-1.5 text-label font-medium">
              Profile
              <SelectControl className="h-9 w-full rounded-control border border-line-input bg-input text-field" value={context.profileId} disabled={loading} onChange={(event) => chooseProfile(event.target.value)}>
                {context.profiles.map((profile) => (
                  <option key={profile.id} value={profile.id}>
                    {profile.name || "Untitled profile"}
                  </option>
                ))}
              </SelectControl>
            </label>
          )}
          {form && context.applicationId === null && <p className="text-label text-muted">Dossier didn’t find which application this page is for. Choose it to use its tailored resume, cover letter and role.</p>}
        </section>
      )}

      {form && form.frames.length > 0 && (
        <section className="rounded-control border border-warning-line bg-warning-surface px-3 py-2 text-meta text-warning">
          Part of this form is in a frame from another site, which the bookmarklet can’t reach.{" "}
          {form.frames.slice(0, 3).map((frame) => (
            <a key={frame.url} className="underline" href={frame.url} target="_blank" rel="noopener noreferrer">
              Open the form on {frame.host}
            </a>
          ))}{" "}
          and click the bookmarklet there.
        </section>
      )}

      {form && context && plan.length > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {questions.length > 0 && (
              <Button variant="secondary" size="sm" disabled={drafting || loading} onClick={() => void draft(form, context, questions)}>
                <Sparkles size={14} aria-hidden="true" />
                {drafting ? `${draftJobState?.step ?? "Drafting"}…` : `Draft ${Math.min(questions.length, MAX_DRAFTS)} answer${questions.length === 1 ? "" : "s"} with AI`}
              </Button>
            )}
            <Button variant="secondary" size="sm" disabled={!canFill} onClick={rescan}>
              <RefreshCw size={14} aria-hidden="true" /> Read the page again
            </Button>
            <Button variant="text" size="sm" onClick={() => void copyAll(form, plan, allEdits)}>
              <Copy size={14} aria-hidden="true" /> Copy all answers
            </Button>
          </div>
          {questions.length > 0 && <p className="-mt-3 text-label text-muted">AI drafts use your profile, the posting and the facts you gave for this application. Read each one: you send them, not Dossier.</p>}

          <FieldRows
            fields={form.fields}
            plan={plan}
            edits={allEdits}
            // What to check in a draft prepared in the queue, unless one drafted here says more.
            missing={{ ...merged.notes, ...missing }}
            attach={attach}
            hasFile={{ resume: context.answers.files.resume, letter: context.answers.files.coverLetter }}
            onEdit={(id, edit) => setEdits((current) => ({ ...current, [id]: edit }))}
            onAttach={(doc, on) => setAttach((current) => ({ ...current, [doc]: on }))}
          />

          {/* (Xperia fork) On a phone it stays where it is: kept on screen, it took a quarter of it. */}
          <section className={cn("sticky bottom-0 flex flex-col gap-3 rounded-panel border border-line-card bg-card p-4 shadow-raised max-sm:static")}>
            {application && (
              <div className="flex flex-col gap-2">
                <Checkbox label="Note on the application that I filled this form (no values)" checked={note} onChange={(event) => setNote(event.target.checked)} />
                {note && <Checkbox label="Keep my answers to the questions in that note, to reuse them" checked={keepAnswers} onChange={(event) => setKeepAnswers(event.target.checked)} />}
              </div>
            )}
            {fileRows.length > 0 && !application && <p className="text-label text-muted">Choose the application to attach its tailored resume and cover letter.</p>}
            <Button size="lg" disabled={!canFill || filling || loading || drafting} onClick={() => void fill(form, context, plan, allEdits)}>
              {filling ? "Filling…" : `Fill the form on ${host}`}
            </Button>
            {outcome && (
              <div role="status" className="text-meta">
                <p>
                  Filled {outcome.filled} field{outcome.filled === 1 ? "" : "s"}. Go back to the page: green fields are filled, amber ones need you. Check everything, then submit it yourself.
                  {context.inQueue || auto ? " Then say in Ready to validate that you sent it." : ""}
                </p>
                {outcome.check.length > 0 && <Failures items={outcome.check} />}
                {outcome.failed.length > 0 && <Failures items={outcome.failed} />}
              </div>
            )}
            {outcome && application && written.length > 0 && !kept && (
              <div role="group" aria-label="Remember these answers" className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
                <p className="w-full text-meta">Remember the {written.length === 1 ? "answer" : `${written.length} answers`} you wrote, for the next form that asks the same?</p>
                {application.company && (
                  <Button variant="secondary" size="sm" onClick={() => void remember("company")}>
                    For {application.company}
                  </Button>
                )}
                <Button variant="secondary" size="sm" onClick={() => void remember("all")}>
                  For every company
                </Button>
              </div>
            )}
          </section>
        </>
      )}

      {context && (
        <details className="rounded-panel border border-line-card bg-card p-4" open={!form}>
          <summary className="cursor-pointer text-field font-medium">All your answers, to copy</summary>
          <AnswerList answers={context.answers} />
        </details>
      )}
    </div>
  );
}

/** Fields to look at on the page, each with why. */
const Failures = ({ items }: { items: readonly { label: string; why: string }[] }) => (
  <ul className="mt-1 list-disc pl-5 text-warning">
    {items.map((item, index) => (
      <li key={index} className="break-words">
        {item.label}: {item.why}
      </li>
    ))}
  </ul>
);

/** The answers the user wrote in this window, worth keeping for the next form that asks the same. */
const writtenHere = (form: FormMessage, plan: readonly PlannedField[], edits: Readonly<Record<string, RowEdit>>) =>
  plan
    .flatMap((row, index) => {
      const edit = edits[row.id];
      const field = form.fields[index];
      const question = (field.label || field.placeholder).trim().slice(0, 500);
      if (edit?.by !== "user" || !edit.value.trim() || !question || isLeftAlone(row) || row.classification.type === "eeo") return [];
      return field.kind === "checkbox" || field.kind === "checkboxes" ? [] : [{ question, options: field.options, answer: edit.value.trim().slice(0, 4000) }];
    })
    .slice(0, 40);

/** A field's label as the page shows it, for messages. */
function labelOf(form: FormMessage | null, id: string): string {
  const field = form?.fields.find((entry) => entry.id === id);
  return field?.label || field?.placeholder || field?.name || "A field without a label";
}

/** Every field's answer as "Label: answer" lines. */
async function copyAll(form: FormMessage, plan: readonly PlannedField[], edits: Readonly<Record<string, RowEdit>>) {
  const lines = plan.flatMap((row) => {
    const value = rowValue(row, edits[row.id]);
    return value?.value && form.fields.find((field) => field.id === row.id)?.kind !== "file" ? [`${labelOf(form, row.id)}: ${value.value}`] : [];
  });
  toast((await copyText(lines.join("\n\n"))) ? "Copied every answer." : "That didn't copy. Select the text and copy it yourself.");
}
