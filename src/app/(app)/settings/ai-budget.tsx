"use client";

import { useState, type ChangeEvent, type KeyboardEvent } from "react";

import { useTrackSave } from "@/components/save-tracker";
import { toastResult } from "@/components/toast";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

import { updateSettings } from "./actions";

export type AiBudgetSettings = {
  /** Euros a month, all AI use counted. */
  aiMonthlyBudget: number;
  /** Euros per million tokens. */
  aiPriceInput: number;
  aiPriceOutput: number;
  /** The language of what Dossier writes for the user. */
  studyLanguage: string;
};

type Amount = "aiMonthlyBudget" | "aiPriceInput" | "aiPriceOutput";

const MAX = 1000;
/** A typed amount, with a comma or a point; null when it isn't one from 0 to 1,000. */
function amountOf(typed: string): number | null {
  const text = typed.trim().replace(/\s|€/g, "").replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(text)) return null;
  const value = Number(text);
  return value <= MAX ? Math.round(value * 100) / 100 : null;
}

/**
 * (Xperia fork) Settings → AI: how much AI Dossier may use on its own in a
 * month, in euros, the prices it counts that with, and the language of what
 * it writes for the user. Each field saves when it's left.
 */
export function AiBudget({ initial, spent }: { initial: AiBudgetSettings; /** This month's estimate so far, in euros. */ spent: number }) {
  const track = useTrackSave();
  const [saved, setSaved] = useState(initial);
  const [typed, setTyped] = useState({
    aiMonthlyBudget: String(initial.aiMonthlyBudget),
    aiPriceInput: String(initial.aiPriceInput),
    aiPriceOutput: String(initial.aiPriceOutput),
    studyLanguage: initial.studyLanguage,
  });
  const [problems, setProblems] = useState<Partial<Record<keyof AiBudgetSettings, boolean>>>({});

  const save = async (changes: Partial<AiBudgetSettings>) => {
    const result = toastResult(await track(updateSettings(changes)));
    if (result.ok) setSaved((current) => ({ ...current, ...changes }));
  };
  const saveAmount = (field: Amount) => {
    const value = amountOf(typed[field]);
    setProblems((current) => ({ ...current, [field]: value === null }));
    if (value === null || value === saved[field]) return;
    void save({ [field]: value });
  };
  const saveLanguage = () => {
    const value = typed.studyLanguage.trim();
    setProblems((current) => ({ ...current, studyLanguage: value.length === 0 || value.length > 60 }));
    if (!value || value.length > 60 || value === saved.studyLanguage) return;
    void save({ studyLanguage: value });
  };
  const field = (name: keyof AiBudgetSettings, onSave: () => void) => ({
    value: typed[name],
    autoComplete: "off",
    onChange: (event: ChangeEvent<HTMLInputElement>) => setTyped((current) => ({ ...current, [name]: event.target.value })),
    onBlur: onSave,
    onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => {
      if (event.key === "Enter") {
        event.preventDefault();
        onSave();
      }
    },
  });
  const amountError = (name: Amount) => (problems[name] ? `An amount in euros, from 0 to ${MAX.toLocaleString("en-US")}.` : undefined);

  return (
    <Card padding="none" className="grid gap-x-[18px] gap-y-5 px-7 py-[26px] sm:grid-cols-2">
      <Input
        className="sm:col-span-2"
        label="Monthly AI budget, in €"
        type="text"
        inputMode="decimal"
        {...field("aiMonthlyBudget", () => saveAmount("aiMonthlyBudget"))}
        error={amountError("aiMonthlyBudget")}
        hint={
          problems.aiMonthlyBudget
            ? undefined
            : `About €${spent.toFixed(2)} so far this month. It counts all AI use, what you ask for too. What Dossier does with AI on its own (studying postings, preparing applications) stops at the budget, and the month's money comes a few days at a time, so a busy week can't spend it all. What you ask for is never held back. 0 means it never uses AI on its own.`
        }
      />
      <Input label="Price per million input tokens, in €" type="text" inputMode="decimal" {...field("aiPriceInput", () => saveAmount("aiPriceInput"))} error={amountError("aiPriceInput")} hint={problems.aiPriceInput ? undefined : "What your provider charges, to estimate the cost."} />
      <Input label="Price per million output tokens, in €" type="text" inputMode="decimal" {...field("aiPriceOutput", () => saveAmount("aiPriceOutput"))} error={amountError("aiPriceOutput")} hint={problems.aiPriceOutput ? undefined : "Thinking counts as output."} />
      <Input
        className="sm:col-span-2"
        label="Language of Dossier's notes to you"
        type="text"
        maxLength={60}
        {...field("studyLanguage", saveLanguage)}
        error={problems.studyLanguage ? "A language's name, such as Spanish." : undefined}
        hint={problems.studyLanguage ? undefined : "For the verdict on a posting, the doubts to confirm and the hard questions to prepare. Documents keep their own language."}
      />
    </Card>
  );
}
