"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";

import { toastResult } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { saveRelevantRoles } from "@/lib/preparation/actions";

export type RolesQuestion = { profileId: string; profileName: string; options: { id: string; label: string; guessed: boolean }[] };

/** (Xperia fork) Which of the profile's jobs count as years of experience in what it looks for; Dossier's guess is ticked. */
export function RelevantRoles({ question: { profileId, profileName, options }, named }: { question: RolesQuestion; /** There are several profiles, so it says which. */ named: boolean }) {
  const router = useRouter();
  const heading = useId();
  const [chosen, setChosen] = useState<readonly string[]>(options.filter((option) => option.guessed).map((option) => option.id));
  const [pending, startTransition] = useTransition();
  const save = () =>
    startTransition(async () => {
      if (toastResult(await saveRelevantRoles({ profileId, roleIds: [...chosen] })).ok) router.refresh();
    });
  return (
    <section aria-labelledby={heading} className="flex min-w-0 flex-col gap-3 rounded-card border border-line-card bg-card p-4 shadow-card sm:p-5">
      <div className="flex flex-col gap-1">
        <h3 id={heading} className="text-field font-medium text-pretty">
          Which of these jobs count as experience for {named && profileName ? `“${profileName}”` : "the jobs you're looking for"}?
        </h3>
        <p className="text-meta text-pretty text-muted">So “3 years of experience” is compared with the right years. Personal projects never count as years.</p>
      </div>
      <div className="flex flex-col gap-2 pointer-coarse:gap-3">
        {options.map((option) => (
          <Checkbox key={option.id} label={option.label} checked={chosen.includes(option.id)} onChange={(event) => setChosen((current) => (event.target.checked ? [...current, option.id] : current.filter((id) => id !== option.id)))} />
        ))}
      </div>
      <div>
        <Button size="sm" variant="secondary" aria-disabled={pending || undefined} onClick={() => !pending && save()}>
          {pending ? "Saving…" : chosen.length === 0 ? "None of them" : "Save"}
        </Button>
      </div>
    </section>
  );
}
