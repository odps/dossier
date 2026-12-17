"use client";

import { Copy, Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { toast, toastResult } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/cn";
import { copyText } from "@/lib/copy-text";
import { savePreparedAnswer } from "@/lib/preparation/actions";
import type { QueueAnswer } from "@/lib/preparation/queue";

const isEmpty = (answer: QueueAnswer) => answer.value === "" && !answer.values?.length;
/** Required and without an answer: only the user can give it. */
export const needsAnswer = (answer: QueueAnswer) => answer.required && isEmpty(answer);

/** Where an answer comes from, in words; the colour only repeats it. */
function sourceOf(answer: QueueAnswer): { text: string; tone: "warning" | "success" | "plain" } {
  if (needsAnswer(answer)) return { text: "Needs you", tone: "warning" };
  if (isEmpty(answer)) return { text: "Left empty", tone: "plain" };
  if (answer.by === "user") return { text: "Yours", tone: "success" };
  if (answer.by === "ai") return { text: "AI draft: read it", tone: "warning" };
  if (answer.by === "saved") return { text: "You said this before", tone: "warning" };
  return answer.review ? { text: "Check it", tone: "warning" } : { text: "Your profile", tone: "plain" };
}
const TONES = { warning: "bg-warning-surface text-warning", success: "bg-change text-success", plain: "bg-track text-muted" };

const shownValue = (answer: QueueAnswer) => (answer.kind === "checkbox" ? (answer.value === "true" ? "Ticked" : answer.value === "false" ? "Not ticked" : "") : answer.values?.length ? answer.values.join(", ") : answer.value);

/** (Xperia fork) A form's prepared answers, each to read, copy or change. `asked` are the questions shown above, answered there. */
export function AnswerRows({ applicationId, answers, asked, label }: { applicationId: string; answers: readonly QueueAnswer[]; asked: ReadonlySet<string>; label: string }) {
  return (
    <ul aria-label={label} className="flex flex-col divide-y divide-line">
      {answers.map((answer, index) => (
        <AnswerRow key={`${answer.ref.htmlId || answer.ref.name || answer.ref.label}-${index}`} applicationId={applicationId} answer={answer} askedAbove={needsAnswer(answer) && answer.questionKey !== null && asked.has(answer.questionKey)} />
      ))}
    </ul>
  );
}

function AnswerRow({ applicationId, answer, askedAbove }: { applicationId: string; answer: QueueAnswer; askedAbove: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [pending, startTransition] = useTransition();
  const open = editing || (needsAnswer(answer) && !askedAbove);
  const value = shownValue(answer);
  const source = sourceOf(answer);
  // Under a draft, what it rests on and what to check in it; else why it's empty or to check.
  const note = answer.by === "ai" && answer.evidence ? `Based on your profile: “${answer.evidence}”` : answer.evidence;

  const save = (next: string, values?: string[]) =>
    startTransition(async () => {
      const result = toastResult(await savePreparedAnswer({ id: applicationId, ref: answer.ref, value: next, ...(values ? { values } : {}) }));
      if (!result.ok) return;
      setEditing(false);
      router.refresh();
    });
  const copy = async () => toast((await copyText(value)) ? "Copied." : "That didn't copy. Select the text and copy it yourself.");

  return (
    <li className="flex min-w-0 flex-col gap-1.5 py-3 first:pt-1 last:pb-1">
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 text-meta font-medium break-words">
          {answer.label}
          {answer.required && <span className="font-normal text-muted"> (required)</span>}
        </p>
        <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-label", TONES[source.tone])}>{source.text}</span>
      </div>
      {open ? (
        <AnswerEditor answer={answer} pending={pending} onSave={save} onCancel={editing ? () => setEditing(false) : undefined} />
      ) : askedAbove ? (
        <p className="text-meta text-muted">
          Waiting for your answer in <a href="#questions" className="underline underline-offset-2">Questions for you</a>.
        </p>
      ) : (
        <>
          {value && <p className="text-sm break-words whitespace-pre-line">{value}</p>}
          {note && !isEmpty(answer) && <p className="text-label break-words text-muted">{note}</p>}
          {answer.missing && <p className={cn("text-label break-words", isEmpty(answer) ? "text-muted" : "text-warning")}>{answer.missing}</p>}
          <div className="flex gap-4">
            <Button variant="text" size="sm" aria-label={`${value ? "Change" : "Answer"}: ${answer.label}`} onClick={() => setEditing(true)}>
              <Pencil size={13} aria-hidden="true" /> {value ? "Change" : "Answer"}
            </Button>
            {value && answer.kind !== "checkbox" && (
              <Button variant="text" size="sm" aria-label={`Copy: ${answer.label}`} onClick={() => void copy()}>
                <Copy size={13} aria-hidden="true" /> Copy
              </Button>
            )}
          </div>
        </>
      )}
    </li>
  );
}

function AnswerEditor({ answer, pending, onSave, onCancel }: { answer: QueueAnswer; pending: boolean; onSave: (value: string, values?: string[]) => void; onCancel?: () => void }) {
  const [text, setText] = useState(answer.value);
  const [ticked, setTicked] = useState<readonly string[]>(answer.values ?? []);
  const several = answer.kind === "checkboxes";
  const choices = answer.kind === "checkbox" ? ["true", "false"] : answer.choices;
  const words = (choice: string) => (answer.kind === "checkbox" ? (choice === "true" ? "Tick it" : "Leave it unticked") : choice);
  const value = several ? answer.choices.filter((choice) => ticked.includes(choice)) : null;
  // Emptying an answer is fine; saving what's still empty isn't an answer.
  const ready = value ? value.length > 0 || !isEmpty(answer) : text.trim() !== "" || !isEmpty(answer);
  return (
    <div className="flex flex-col gap-2.5">
      {answer.help && <p className="text-label break-words text-muted">{answer.help}</p>}
      {answer.missing && isEmpty(answer) && <p className="text-label break-words text-muted">{answer.missing}</p>}
      {several ? (
        <div role="group" aria-label={answer.label} className="flex max-h-72 flex-col gap-2 overflow-y-auto pointer-coarse:gap-3">
          {answer.choices.map((choice, index) => (
            <Checkbox key={index} label={choice} checked={ticked.includes(choice)} onChange={(event) => setTicked((current) => (event.target.checked ? [...current, choice] : current.filter((entry) => entry !== choice)))} />
          ))}
        </div>
      ) : choices.length > 0 ? (
        <Select aria-label={answer.label} value={text} onChange={(event) => setText(event.target.value)}>
          <option value="">{answer.required ? "Choose…" : "Leave it empty"}</option>
          {choices.map((choice, index) => (
            <option key={index} value={choice}>
              {words(choice)}
            </option>
          ))}
        </Select>
      ) : (
        <Textarea aria-label={answer.label} rows={text.length > 300 ? 8 : answer.kind === "textarea" ? 4 : 1} maxLength={4000} value={text} onChange={(event) => setText(event.target.value)} />
      )}
      <div className="flex flex-wrap items-center gap-4">
        <Button size="sm" variant="secondary" aria-disabled={pending || !ready || undefined} onClick={() => !pending && ready && (value ? onSave(value.join(", "), value) : onSave(text.trim()))}>
          {pending ? "Saving…" : "Save"}
        </Button>
        {onCancel && (
          <Button variant="text" size="sm" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </div>
  );
}
