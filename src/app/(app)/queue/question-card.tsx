"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition, type ReactNode } from "react";

import { toast, toastResult } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { answerDoubt, dismissDoubt } from "@/lib/questions/actions";
import { skillFactText, type QuestionView } from "@/lib/questions/types";

const SKILL_LEVELS = [
  { value: "job", label: "In a job" },
  { value: "personal", label: "Own project" },
  { value: "poc", label: "Only a proof of concept" },
  { value: "none", label: "No" },
] as const;
const CLAIM_LEVELS = [
  { value: "yes", label: "Yes, that's right" },
  { value: "nuance", label: "Not quite" },
  { value: "no", label: "No" },
] as const;
const WHERE = [
  { value: "profile", label: "For every application" },
  { value: "application", label: "Only for this one" },
] as const;

type Answer = Omit<Parameters<typeof answerDoubt>[0], "id">;

/**
 * (Xperia fork) Something only the user can answer: a skill postings ask for,
 * a claim in a document, or a form's question. Whatever becomes a fact of the
 * profile is shown as it will be kept before it's saved.
 */
export function QuestionCard({
  question,
  waiting = 0,
  level = 3,
}: {
  question: QuestionView;
  /** How many applications wait for it. */
  waiting?: number;
  /** Its heading's level: 5 inside an application's card, under its parts' headings. */
  level?: 3 | 5;
}) {
  const Heading = level === 5 ? "h5" : "h3";
  const router = useRouter();
  const heading = useId();
  const [pending, startTransition] = useTransition();

  const answer = (given: Answer, done: string) =>
    startTransition(async () => {
      const result = toastResult(await answerDoubt({ id: question.id, ...given }));
      if (!result.ok) return;
      if (!result.toast) toast(done);
      router.refresh();
    });
  const dismiss = () =>
    startTransition(async () => {
      if (toastResult(await dismissDoubt({ id: question.id })).ok) router.refresh();
    });

  const Form = question.kind === "skill" ? SkillAnswer : question.kind === "confirm" ? ClaimAnswer : FormAnswer;
  return (
    <section aria-labelledby={heading} className="flex min-w-0 flex-col gap-3 rounded-card border border-line-card bg-card p-4 shadow-card sm:p-5">
      <div className="flex flex-col gap-1">
        <Heading id={heading} className="text-field font-medium text-pretty break-words">
          {question.text}
        </Heading>
        {question.why && <p className="text-meta text-pretty break-words text-muted">{question.why}</p>}
        {question.kind === "form" && (
          <p className="text-meta text-muted">
            {question.data.company ? `${question.data.company} asks this in its form.` : waiting > 1 ? `${waiting} of your applications ask this: answer it once for all.` : "An application form asks this. Dossier will remember your answer."}
          </p>
        )}
      </div>
      <Form question={question} heading={heading} pending={pending} onAnswer={answer} skip={<SkipButton pending={pending} onClick={dismiss} />} />
    </section>
  );
}

type FormProps = { question: QuestionView; heading: string; pending: boolean; onAnswer: (answer: Answer, done: string) => void; skip: ReactNode };

const SkipButton = ({ pending, onClick }: { pending: boolean; onClick: () => void }) => (
  <Button variant="text" size="sm" aria-disabled={pending || undefined} onClick={() => !pending && onClick()}>
    Don&apos;t ask me this
  </Button>
);

/** Save, and the way out, on one line that wraps. */
function Actions({ label = "Save", ready, pending, onSave, children }: { label?: string; ready: boolean; pending: boolean; onSave: () => void; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <Button size="sm" variant="secondary" aria-disabled={pending || !ready || undefined} onClick={() => !pending && ready && onSave()}>
        {pending ? "Saving…" : label}
      </Button>
      {children}
    </div>
  );
}

function SkillAnswer({ question, heading, pending, onAnswer, skip }: FormProps) {
  const skill = question.data.skill ?? "";
  const [level, setLevel] = useState<(typeof SKILL_LEVELS)[number]["value"] | null>(null);
  const [detail, setDetail] = useState("");
  const [add, setAdd] = useState<boolean | null>(null);
  // A proof of concept isn't a skill to list unless the user says so.
  const addSkill = level !== null && level !== "none" && (add ?? level !== "poc");
  const fact = level ? skillFactText(skill, level, detail) : "";
  return (
    <>
      <SegmentedControl aria-labelledby={heading} options={SKILL_LEVELS} value={level ?? undefined} onValueChange={setLevel} size="sm" className="max-w-full flex-wrap" />
      {level && level !== "none" && (
        <>
          <Textarea label="Where, and what for? (optional)" rows={2} maxLength={500} value={detail} onChange={(event) => setDetail(event.target.value)} />
          <Checkbox label={`Add ${skill} to the profile's skills too`} checked={addSkill} onChange={(event) => setAdd(event.target.checked)} />
        </>
      )}
      {fact && <Remembered>{fact}</Remembered>}
      <Actions ready={level !== null} pending={pending} onSave={() => level && onAnswer({ level, text: detail.trim(), factText: fact || null, saveAs: "profile", addSkill }, "Saved in your profile.")}>
        {skip}
      </Actions>
    </>
  );
}

function ClaimAnswer({ question, heading, pending, onAnswer, skip }: FormProps) {
  // `proposed`: the review's own wording, which "Yes" puts in; "No" then leaves the text as it is.
  const { quote = "", safeText, document, proposed } = question.data;
  const [level, setLevel] = useState<(typeof CLAIM_LEVELS)[number]["value"] | null>(null);
  const [fact, setFact] = useState(quote);
  const [nuance, setNuance] = useState("");
  const [where, setWhere] = useState<(typeof WHERE)[number]["value"]>("profile");
  const said = (level === "yes" ? fact : nuance).trim();
  const place = document === "COVER_LETTER" ? "cover letter" : "resume";
  return (
    <>
      <SegmentedControl aria-labelledby={heading} options={CLAIM_LEVELS} value={level ?? undefined} onValueChange={setLevel} size="sm" className="max-w-full flex-wrap" />
      {level === "yes" && proposed && (
        <p className="text-meta break-words text-muted">
          Your {place} will say: <span className="text-ink">{proposed}</span>
        </p>
      )}
      {level === "yes" && <Textarea label="What Dossier will remember" hint="Change it if you'd say it another way." rows={2} maxLength={1000} value={fact} onChange={(event) => setFact(event.target.value)} />}
      {level === "nuance" && <Textarea label="How was it really?" hint={`Dossier remembers this, and takes the claim out of the ${place}.`} rows={2} maxLength={1000} value={nuance} onChange={(event) => setNuance(event.target.value)} />}
      {(level === "yes" || level === "nuance") && <SegmentedControl aria-label="Where to remember it" options={WHERE} value={where} onValueChange={setWhere} size="sm" className="max-w-full flex-wrap" />}
      {level === "no" && (
        <p className="text-meta break-words text-muted">
          {proposed ? (
            `Your ${place} stays as it is.`
          ) : safeText ? (
            <>
              Your {place} will say instead: <span className="text-ink">{safeText}</span>
            </>
          ) : (
            `Dossier takes it out of your ${place}.`
          )}
        </p>
      )}
      <Actions
        label={level === "no" && !proposed ? `Change the ${place}` : "Save"}
        ready={level === "no" || (level !== null && said !== "")}
        pending={pending}
        onSave={() => level && onAnswer({ level, text: level === "no" ? "" : said, factText: level === "no" ? null : said, saveAs: level === "no" ? null : where, addSkill: false }, level === "yes" || proposed ? "Saved." : `Your ${place} is changed.`)}
      >
        {skip}
      </Actions>
    </>
  );
}

function FormAnswer({ question, pending, onAnswer, skip }: FormProps) {
  const options = question.data.options ?? [];
  const [text, setText] = useState("");
  const said = text.trim();
  return (
    <>
      {options.length > 0 ? (
        <Select aria-label={question.text} value={text} onChange={(event) => setText(event.target.value)}>
          <option value="">Choose…</option>
          {options.map((option, index) => (
            <option key={index} value={option}>
              {option}
            </option>
          ))}
        </Select>
      ) : (
        <Textarea aria-label={question.text} rows={2} maxLength={4000} value={text} onChange={(event) => setText(event.target.value)} />
      )}
      <Actions ready={said !== ""} pending={pending} onSave={() => onAnswer({ level: "text", text: said, factText: null, saveAs: null, addSkill: false }, "Saved, in every form that asks it.")}>
        {skip}
      </Actions>
    </>
  );
}

const Remembered = ({ children }: { children: ReactNode }) => (
  <p className="text-meta break-words text-muted">
    Dossier will remember: <span className="text-ink">{children}</span>
  </p>
);
