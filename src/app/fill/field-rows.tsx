"use client";

import { Copy } from "lucide-react";
import type { ReactNode } from "react";

import { toast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { controlClassName } from "@/components/ui/field";
import { SelectControl } from "@/components/ui/select";
import { cn } from "@/lib/cn";
import { copyText } from "@/lib/copy-text";
import { ANSWER_LABELS, describe, type Answers, type PlannedField, type TextKey } from "@/lib/form-filler/match";
import type { ScannedField } from "@/lib/form-filler/types";
import { isLeftAlone, rowValue, type RowEdit } from "@/lib/form-filler/window";

// (Xperia fork) The /fill window's list of the page's fields: each with what
// Dossier would put there, editable, and a copy button.

type Group = { title: string; hint: string; rows: number[] };

const BADGES = {
  fill: { text: "Fills", className: "bg-change text-success" },
  review: { text: "Check", className: "bg-warning-surface text-warning" },
  empty: { text: "Needs you", className: "bg-warning-surface text-warning" },
  skip: { text: "Left alone", className: "bg-track text-muted" },
  user: { text: "Yours", className: "bg-change text-success" },
  ai: { text: "AI draft: check", className: "bg-warning-surface text-warning" },
} as const;

const fieldLabel = (field: ScannedField) => field.label || field.placeholder || field.name || "A field without a label";

async function copy(value: string) {
  toast((await copyText(value)) ? "Copied." : "That didn't copy. Select the text and copy it yourself.");
}

export function FieldRows({
  fields,
  plan,
  edits,
  missing,
  attach,
  hasFile,
  onEdit,
  onAttach,
}: {
  fields: readonly ScannedField[];
  plan: readonly PlannedField[];
  edits: Readonly<Record<string, RowEdit>>;
  /** What the AI said is missing for a question it couldn't answer, or (Xperia fork) what to check in one it drafted. */
  missing: Readonly<Record<string, string>>;
  attach: { resume: boolean; letter: boolean };
  hasFile: { resume: boolean; letter: boolean };
  onEdit: (id: string, edit: RowEdit) => void;
  onAttach: (doc: "resume" | "letter", on: boolean) => void;
}) {
  const groups: Group[] = [
    { title: "Dossier fills", hint: "From your profile, the application or answers you saved.", rows: [] },
    { title: "Needs you", hint: "Dossier has no answer for these: write one here or on the page.", rows: [] },
    { title: "Left alone", hint: "Consent boxes, sensitive questions and fields the page already filled.", rows: [] },
  ];
  // By Dossier's plan, not the edits, so a row doesn't move (and lose focus) while the user types in it.
  plan.forEach((row, index) => groups[row.status === "skip" ? 2 : row.status === "empty" ? 1 : 0].rows.push(index));

  return (
    <div className="flex flex-col gap-5">
      {groups
        .filter((group) => group.rows.length > 0)
        .map((group) => (
          <section key={group.title} className="flex flex-col gap-2" aria-label={group.title}>
            <div>
              <h2 className="text-field font-medium">
                {group.title} <span className="text-muted">({group.rows.length})</span>
              </h2>
              <p className="text-label text-muted">{group.hint}</p>
            </div>
            <ul className="flex flex-col divide-y divide-line rounded-panel border border-line-card bg-card">
              {group.rows.map((index) => (
                <FieldRow
                  key={plan[index].id}
                  field={fields[index]}
                  row={plan[index]}
                  edit={edits[plan[index].id]}
                  missing={missing[plan[index].id]}
                  attach={attach}
                  hasFile={hasFile}
                  onEdit={onEdit}
                  onAttach={onAttach}
                />
              ))}
            </ul>
          </section>
        ))}
    </div>
  );
}

function FieldRow({
  field,
  row,
  edit,
  missing,
  attach,
  hasFile,
  onEdit,
  onAttach,
}: {
  field: ScannedField;
  row: PlannedField;
  edit: RowEdit | undefined;
  missing: string | undefined;
  attach: { resume: boolean; letter: boolean };
  hasFile: { resume: boolean; letter: boolean };
  onEdit: (id: string, edit: RowEdit) => void;
  onAttach: (doc: "resume" | "letter", on: boolean) => void;
}) {
  const value = rowValue(row, edit);
  const shown = edit?.value ?? value?.value ?? "";
  const badge = edit ? BADGES[edit.by] : BADGES[row.status];
  const locked = isLeftAlone(row);
  const label = fieldLabel(field);
  const set = (text: string) => onEdit(row.id, { value: text, by: "user" });
  // (Xperia fork) A draft keeps its note ("check it's true"); one the user wrote over needs none.
  const note = !missing || edit?.by === "user" ? null : edit?.by === "ai" && shown ? `Check it: ${missing}` : `The AI couldn’t answer: ${missing}`;
  const controlId = `field-${row.id}`;

  let editor: ReactNode = null;
  if (field.kind === "file") {
    const doc = row.classification.type === "answer" && row.classification.key === "coverLetterFile" ? "letter" : row.classification.type === "answer" && row.classification.key === "resumeFile" ? "resume" : null;
    editor = doc ? (
      <Checkbox
        label={doc === "resume" ? "Attach the tailored resume (PDF)" : "Attach the cover letter (PDF)"}
        checked={hasFile[doc] && attach[doc]}
        disabled={!hasFile[doc]}
        onChange={(event) => onAttach(doc, event.target.checked)}
      />
    ) : (
      <p className="text-label text-muted">Attach this one yourself on the page.</p>
    );
  } else if (locked) {
    editor = null;
  } else if (field.kind === "select" || field.kind === "radio" || field.kind === "buttons" || (field.kind === "combobox" && field.options.length > 0)) {
    editor = (
      <SelectControl id={controlId} compact className="h-8 w-full rounded-control border border-line-input bg-input text-control" value={shown} onChange={(event) => set(event.target.value)}>
        <option value="">Leave it empty</option>
        {field.options.map((option, index) => (
          <option key={index} value={option}>
            {option}
          </option>
        ))}
      </SelectControl>
    );
  } else if (field.kind === "checkbox") {
    editor = (
      <SelectControl id={controlId} compact className="h-8 w-full rounded-control border border-line-input bg-input text-control" value={shown === "true" ? "true" : shown === "false" ? "false" : ""} onChange={(event) => set(event.target.value)}>
        <option value="">Leave it as it is</option>
        <option value="true">Tick it</option>
        <option value="false">Leave it unticked</option>
      </SelectControl>
    );
  } else if (field.kind === "checkboxes") {
    const ticked = new Set(edit?.values ?? value?.values ?? []);
    editor = (
      <div className="flex flex-col gap-1">
        {field.options.map((option, index) => (
          <Checkbox
            key={index}
            label={option}
            checked={ticked.has(option)}
            onChange={(event) => {
              const next = field.options.filter((entry) => (entry === option ? event.target.checked : ticked.has(entry)));
              onEdit(row.id, { value: next.join(", "), values: next, by: "user" });
            }}
          />
        ))}
      </div>
    );
  } else if (field.kind === "textarea" || row.draftable || shown.length > 80) {
    editor = <textarea id={controlId} className={cn(controlClassName, "resize-y px-2.5 py-1.5 text-control leading-[1.5]")} rows={shown.length > 300 ? 8 : 3} value={shown} onChange={(event) => set(event.target.value)} />;
  } else {
    editor = <input id={controlId} className={cn(controlClassName, "h-8 px-2.5 text-control")} type={field.kind === "date" ? "date" : "text"} value={shown} onChange={(event) => set(event.target.value)} />;
  }

  return (
    <li className="flex flex-col gap-1.5 px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <label htmlFor={editor && !locked && field.kind !== "file" && field.kind !== "checkboxes" ? controlId : undefined} className="min-w-0 text-control font-medium break-words">
          {label}
          {field.required && <span className="text-muted"> (required)</span>}
        </label>
        <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-label", badge.className)}>{badge.text}</span>
      </div>
      <p className="text-label text-muted">
        {describe(row.classification)}
        {(row.why || note) && ` · ${note ?? row.why}`}
      </p>
      {editor}
      {shown && field.kind !== "file" && !locked && (
        <Button variant="text" size="sm" className="self-start" onClick={() => void copy(shown)}>
          <Copy size={13} aria-hidden="true" /> Copy
        </Button>
      )}
    </li>
  );
}

/** The order the answers are listed in to copy. */
const COPY_ORDER: TextKey[] = [
  "fullName",
  "firstName",
  "lastName",
  "email",
  "phone",
  "location",
  "address",
  "linkedin",
  "github",
  "portfolio",
  "currentCompany",
  "currentTitle",
  "desiredRole",
  "yearsExperience",
  "salary",
  "noticePeriod",
  "startDate",
  "drivingLicence",
  "languages",
  "education",
  "school",
  "howDidYouHear",
  "headline",
  "summary",
  "coverLetterText",
];

/** Every answer Dossier has, each with a copy button: for forms the bookmarklet can't fill. */
export function AnswerList({ answers }: { answers: Answers }) {
  const entries = COPY_ORDER.flatMap((key) => (answers.text[key] ? [{ key, label: ANSWER_LABELS[key], value: answers.text[key]! }] : []));
  if (entries.length === 0) return <p className="mt-3 text-meta text-muted">Your profile has nothing to copy yet.</p>;
  return (
    <dl className="mt-3 flex flex-col divide-y divide-line">
      {entries.map((entry) => (
        <div key={entry.key} className="flex items-start justify-between gap-3 py-2">
          <div className="min-w-0">
            <dt className="text-label text-muted">{entry.label}</dt>
            <dd className={cn("text-control break-words", entry.value.length > 200 && "line-clamp-4 whitespace-pre-line")}>{entry.value}</dd>
          </div>
          <Button variant="text" size="sm" aria-label={`Copy ${entry.label.toLowerCase()}`} onClick={() => void copy(entry.value)}>
            <Copy size={13} aria-hidden="true" />
          </Button>
        </div>
      ))}
    </dl>
  );
}
