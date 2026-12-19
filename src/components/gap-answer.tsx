"use client";

import { useId, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Textarea } from "@/components/ui/textarea";
import { skillFactText } from "@/lib/questions/types";
import { answerGap } from "@/lib/scoring/gap-actions";

import { toastResult } from "./toast";

/** A must-have the profile doesn't mention: the posting's words, and the skill it's about when there is one. */
export type Gap = { text: string; skill: string | null };

const LEVELS = [
  { value: "job", label: "In a job" },
  { value: "personal", label: "Own project" },
  { value: "poc", label: "Only a proof of concept" },
  { value: "none", label: "No" },
] as const;
type Level = (typeof LEVELS)[number]["value"];

/**
 * (Xperia fork) The must-haves the profile doesn't mention. That doesn't
 * mean the user can't do them, so each skill can be answered right here: what
 * it becomes in the profile is shown before it's saved.
 */
export function GapAnswers({ gaps, profileId }: { gaps: readonly Gap[]; profileId: string | null }) {
  const [open, setOpen] = useState<string | null>(null);
  const [answered, setAnswered] = useState<readonly string[]>([]);
  const heading = useId();
  // Several lines about one skill get one Answer, on the first of them.
  const firstOf = (skill: string) => gaps.find((gap) => gap.skill?.toLowerCase() === skill.toLowerCase())?.text;
  return (
    <section aria-labelledby={heading} className="flex flex-col gap-2">
      <h3 id={heading} className="text-label font-medium text-muted">
        Not in your profile
      </h3>
      <ul className="flex flex-col gap-2">
        {gaps.map(({ text, skill }) => (
          <li key={text} className="flex flex-col gap-2 text-[13.5px] text-ink">
            <div className="flex items-start gap-3">
              <span className="min-w-0 flex-1 break-words">{text}</span>
              {skill &&
                firstOf(skill) === text &&
                (answered.includes(skill) ? (
                  <span className="flex-none text-meta text-muted">Answered</span>
                ) : (
                  <Button variant="text" size="sm" className="-my-1 flex-none" aria-expanded={open === text} aria-label={`Answer about ${skill}`} onClick={() => setOpen(open === text ? null : text)}>
                    Answer
                  </Button>
                ))}
            </div>
            {skill && open === text && (
              <AnswerForm
                skill={skill}
                profileId={profileId}
                onDone={() => {
                  setAnswered((current) => [...current, skill]);
                  setOpen(null);
                }}
                onCancel={() => setOpen(null)}
              />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function AnswerForm({ skill, profileId, onDone, onCancel }: { skill: string; profileId: string | null; onDone: () => void; onCancel: () => void }) {
  const [level, setLevel] = useState<Level | null>(null);
  const [detail, setDetail] = useState("");
  // As the queue asks it (question-card.tsx): a proof of concept isn't a skill to list unless the user says so.
  const [add, setAdd] = useState<boolean | null>(null);
  const addSkill = level !== null && level !== "none" && (add ?? level !== "poc");
  const [pending, startTransition] = useTransition();
  const question = useId();
  const fact = level ? skillFactText(skill, level, detail.trim()) : "";
  const save = () =>
    startTransition(async () => {
      if (!level) return;
      const result = toastResult(await answerGap({ profileId, skill, level, detail, addSkill: addSkill && profileId !== null }));
      if (result.ok) onDone();
    });
  return (
    <div
      role="group"
      aria-labelledby={question}
      onKeyDown={(event) => {
        if (event.key === "Escape") onCancel();
      }}
      className="flex flex-col gap-3 rounded-control border border-line p-3"
    >
      <p id={question} className="text-sm font-medium">
        Have you used {skill}?
      </p>
      <SegmentedControl aria-labelledby={question} options={LEVELS} value={level ?? undefined} onValueChange={setLevel} size="sm" className="max-w-full flex-wrap" />
      {level && level !== "none" && (
        <>
          <Textarea
            label={
              <>
                Where, and what for? <span className="font-normal text-muted">· optional</span>
              </>
            }
            rows={2}
            maxLength={500}
            value={detail}
            onChange={(event) => setDetail(event.target.value)}
          />
          {profileId && <Checkbox label={`Add ${skill} to the profile's skills too`} checked={addSkill} onChange={(event) => setAdd(event.target.checked)} />}
        </>
      )}
      {fact && (
        <p className="text-meta text-muted">
          Your profile&apos;s facts will say: <span className="text-ink">{fact}</span>
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" aria-disabled={pending || !level || undefined} onClick={() => !pending && level && save()}>
          {pending ? "Saving…" : "Save"}
        </Button>
        <Button variant="text" size="sm" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
