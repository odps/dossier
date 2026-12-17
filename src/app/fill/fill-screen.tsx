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
import type { FillContext } from "@/lib/form-filler/context";
import { planFill } from "@/lib/form-filler/match";
import { originHost } from "@/lib/form-filler/origin";
import { PROTOCOL, PROTOCOL_VERSION, type DossierMessage, type FillFile } from "@/lib/form-filler/types";
import { buildFill, fileNameFrom, readPageMessage, rowValue, type FilledMessage, type FormMessage, type RowEdit } from "@/lib/form-filler/window";

import { draftFormAnswers, loadFill, noteFormFilled } from "./actions";
import { AnswerList, FieldRows } from "./field-rows";

const never = () => () => {};
/** How often, and how many times, the window says hello until the page answers. */
const HELLO_MS = 1000;
const HELLOS = 5;
const MAX_DRAFTS = 10;

type Outcome = { filled: number; failed: { label: string; why: string }[] };

/**
 * (Xperia fork) The /fill window. Linked to a career site's page by the
 * bookmarklet, it lists the page's fields with Dossier's answers, lets the
 * user change any of them or draft the questions with AI, and on Fill sends
 * them to that page's origin only. Without a page, or with a bookmarklet
 * that isn't this install's, it only offers the answers to copy.
 */
export function FillScreen({ from }: { from: string | null }) {
  const hasOpener = useSyncExternalStore(never, () => Boolean(window.opener), () => false);
  const linkable = Boolean(from) && hasOpener;
  const host = from ? originHost(from) : "";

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

  const plan = useMemo(() => (form && context ? planFill(form.fields, context.answers, form.page.lang) : []), [form, context]);

  const load = async (request: Parameters<typeof loadFill>[0]) => {
    setLoading(true);
    const result = await loadFill(request);
    setLoading(false);
    if (!result.ok) return toast(result.error);
    setContext(result.data);
    setEdits({});
    setMissing({});
  };

  /** The documents the last Fill attached, for the note. */
  const sentFiles = useRef<("resume" | "letter")[]>([]);

  // What the page says, heard by the latest render's handlers.
  const handlers = useRef({ form: (message: FormMessage) => void message, filled: (message: FilledMessage) => void message });
  useLayoutEffect(() => {
    handlers.current = {
      form: (message) => {
        setForm(message);
        setOutcome(null);
        void load({ key: message.key, origin: from, page: { url: message.page.url, title: message.page.title }, applicationId: context?.applicationId ?? undefined, profileId: context?.profileId ?? null });
      },
      filled: (message) => {
        setFilling(false);
        const failed = message.results.filter((result) => !result.ok).map((result) => ({ label: labelOf(form, result.id), why: result.why ?? "It didn't take the value." }));
        const filled = message.results.length - failed.length;
        setOutcome({ filled, failed });
        if (note && context?.applicationId) {
          const answers = keepAnswers
            ? plan
                .flatMap((row) => {
                  const value = rowValue(row, edits[row.id]);
                  return row.draftable && value?.value ? [{ question: labelOf(form, row.id).slice(0, 500), answer: value.value.slice(0, 4000) }] : [];
                })
                .slice(0, 40)
            : [];
          const review = plan.filter((row) => row.status === "empty" || row.status === "review").length;
          void noteFormFilled({ applicationId: context.applicationId, host, filled, review, attached: sentFiles.current, answers }).then(toastResult);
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
      setEdits((current) => ({ ...current, ...Object.fromEntries(drafts.filter((draft) => draft.text).map((draft) => [draft.id, { value: draft.text, by: "ai" as const }])) }));
      setMissing((current) => ({ ...current, ...Object.fromEntries(drafts.filter((draft) => !draft.text).map((draft) => [draft.id, draft.missing || "Your profile doesn't say enough to answer this."])) }));
      const empty = drafts.filter((draft) => !draft.text).length;
      toast(empty > 0 ? `Drafted ${drafts.length - empty}. ${empty} need${empty === 1 ? "s" : ""} something your profile doesn't say.` : "Drafted. Read each answer before you fill.");
      setDraftJob(null);
    }
  });
  const drafting = draftJob !== null;

  const questions = form ? plan.filter((row) => row.draftable && !rowValue(row, edits[row.id])) : [];
  const draft = async () => {
    if (!form || !context) return;
    const fieldsById = new Map(form.fields.map((field) => [field.id, field]));
    const result = await draftFormAnswers({
      applicationId: context.applicationId,
      profileId: context.applicationId ? null : context.profileId,
      lang: form.page.lang,
      questions: questions.slice(0, MAX_DRAFTS).map((row) => {
        const field = fieldsById.get(row.id)!;
        return { id: row.id, label: (field.label || field.placeholder || field.name).slice(0, 500), description: field.description.slice(0, 500), maxLength: field.maxLength && field.maxLength <= 4000 ? field.maxLength : null };
      }),
    });
    if (!result.ok) return toast(result.error);
    setDraftJob(result.data.jobId);
  };

  const fill = async () => {
    if (!form || !context?.linked || !from) return;
    const page = window.opener as Window | null;
    if (!page || page.closed) return toast("The page's window is gone. Click the bookmarklet on it again.");
    setFilling(true);
    setOutcome(null);
    const { values, files: wanted, unanswered } = buildFill(form.fields, plan, edits, attach);
    const files: FillFile[] = [];
    sentFiles.current = [];
    for (const { id, doc } of wanted) {
      const what = doc === "resume" ? "tailored resume" : "cover letter";
      try {
        const response = await fetch(`/api/pdf?doc=${doc}&application=${encodeURIComponent(context.applicationId ?? "")}`);
        if (!response.ok) throw new Error(what);
        files.push({ id, name: fileNameFrom(response.headers.get("content-disposition"), `${doc}.pdf`), type: "application/pdf", data: await response.arrayBuffer(), review: false });
        sentFiles.current.push(doc);
      } catch {
        toast(`The ${what}'s PDF couldn't be made: attach it yourself.`);
      }
    }
    page.postMessage({ p: PROTOCOL, v: PROTOCOL_VERSION, type: "fill", values, files, unanswered } satisfies DossierMessage, from);
    // The page answers with what it filled; if it doesn't (it navigated away), don't wait forever.
    setTimeout(() => setFilling(false), 15_000);
  };

  const rescan = () => {
    const page = window.opener as Window | null;
    if (!from || !page || page.closed) return toast("The page's window is gone. Click the bookmarklet on it again.");
    page.postMessage({ p: PROTOCOL, v: PROTOCOL_VERSION, type: "rescan" } satisfies DossierMessage, from);
  };

  const chooseApplication = (value: string) =>
    void load({ key: form?.key ?? null, origin: form ? from : null, page: form ? { url: form.page.url, title: form.page.title } : null, applicationId: value || null, profileId: context?.profileId ?? null });
  const chooseProfile = (value: string) => void load({ key: form?.key ?? null, origin: null, page: null, applicationId: null, profileId: value });

  const application = context?.applications.find((entry) => entry.id === context.applicationId) ?? null;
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
        ) : context && !context.linked ? (
          <p className="rounded-control border border-warning-line bg-warning-surface px-3 py-2 text-meta text-warning" role="alert">
            {host} asked for your answers with a bookmarklet that isn’t this Dossier’s current one, so this window won’t fill its form. If it was yours, get the new one in Form filler. You can still copy answers below.
          </p>
        ) : (
          <p className="text-meta text-muted">
            {host} asked Dossier to fill its form ({form.fields.length} field{form.fields.length === 1 ? "" : "s"}). Check what goes where, change anything, then click Fill. Nothing reaches {host} before that, and Dossier never submits the form: you do.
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
              <Button variant="secondary" size="sm" disabled={drafting || loading} onClick={() => void draft()}>
                <Sparkles size={14} aria-hidden="true" />
                {drafting ? `${draftJobState?.step ?? "Drafting"}…` : `Draft ${Math.min(questions.length, MAX_DRAFTS)} answer${questions.length === 1 ? "" : "s"} with AI`}
              </Button>
            )}
            <Button variant="secondary" size="sm" disabled={!context.linked} onClick={rescan}>
              <RefreshCw size={14} aria-hidden="true" /> Read the page again
            </Button>
            <Button variant="text" size="sm" onClick={() => void copyAll(form, plan, edits)}>
              <Copy size={14} aria-hidden="true" /> Copy all answers
            </Button>
          </div>
          {questions.length > 0 && <p className="-mt-3 text-label text-muted">AI drafts use your profile, the posting and the facts you gave for this application. Read each one: you send them, not Dossier.</p>}

          <FieldRows
            fields={form.fields}
            plan={plan}
            edits={edits}
            missing={missing}
            attach={attach}
            hasFile={{ resume: context.answers.files.resume, letter: context.answers.files.coverLetter }}
            onEdit={(id, edit) => setEdits((current) => ({ ...current, [id]: edit }))}
            onAttach={(doc, on) => setAttach((current) => ({ ...current, [doc]: on }))}
          />

          <section className={cn("sticky bottom-0 flex flex-col gap-3 rounded-panel border border-line-card bg-card p-4 shadow-raised")}>
            {application && (
              <div className="flex flex-col gap-2">
                <Checkbox label="Note on the application that I filled this form (no values)" checked={note} onChange={(event) => setNote(event.target.checked)} />
                {note && <Checkbox label="Keep my answers to the questions in that note, to reuse them" checked={keepAnswers} onChange={(event) => setKeepAnswers(event.target.checked)} />}
              </div>
            )}
            {fileRows.length > 0 && !application && <p className="text-label text-muted">Choose the application to attach its tailored resume and cover letter.</p>}
            <Button size="lg" disabled={!context.linked || filling || loading || drafting} onClick={() => void fill()}>
              {filling ? "Filling…" : `Fill the form on ${host}`}
            </Button>
            {outcome && (
              <div role="status" className="text-meta">
                <p>
                  Filled {outcome.filled} field{outcome.filled === 1 ? "" : "s"}. Go back to the page: green fields are filled, amber ones need you. Check everything, then submit it yourself.
                </p>
                {outcome.failed.length > 0 && (
                  <ul className="mt-1 list-disc pl-5 text-warning">
                    {outcome.failed.map((failure, index) => (
                      <li key={index}>
                        {failure.label}: {failure.why}
                      </li>
                    ))}
                  </ul>
                )}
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

/** A field's label as the page shows it, for messages. */
function labelOf(form: FormMessage | null, id: string): string {
  const field = form?.fields.find((entry) => entry.id === id);
  return field?.label || field?.placeholder || field?.name || "A field without a label";
}

/** Every field's answer as "Label: answer" lines. */
async function copyAll(form: FormMessage, plan: ReturnType<typeof planFill>, edits: Record<string, RowEdit>) {
  const lines = plan.flatMap((row) => {
    const value = rowValue(row, edits[row.id]);
    return value?.value && form.fields.find((field) => field.id === row.id)?.kind !== "file" ? [`${labelOf(form, row.id)}: ${value.value}`] : [];
  });
  toast((await copyText(lines.join("\n\n"))) ? "Copied every answer." : "That didn't copy. Select the text and copy it yourself.");
}
