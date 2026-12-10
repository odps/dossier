"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { toast, toastResult } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { openSearchLinks } from "@/lib/job-search/open-search-links";
import type { SearchQuery } from "@/lib/job-search/search";

import { importAlertEmail } from "./actions";

/**
 * The portals Dossier can't search for the user (Xperia fork,
 * docs/portales-es.md): the same search on their own sites, for the user to
 * open, and a job alert email of theirs to paste. Functional; the redesign
 * restyles it.
 */
export function OpenElsewhere({ query }: { query: Pick<SearchQuery, "keywords" | "place" | "country" | "remoteOnly" | "postedWithin"> }) {
  const links = openSearchLinks(query);
  return (
    <div className="flex flex-col gap-2 text-meta text-muted">
      {links.length > 0 && (
        <p>
          Search it on{" "}
          {links.map((link, index) => (
            <span key={link.name}>
              {index > 0 && (index === links.length - 1 ? " or " : ", ")}
              <a href={link.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-ink">
                {link.name}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </span>
          ))}
          <span aria-hidden>↗</span>. They don&apos;t let Dossier search them, but their job alert emails can: switch on Job alert emails in Settings → Job search.
        </p>
      )}
      <PasteAlert />
    </div>
  );
}

function PasteAlert() {
  const router = useRouter();
  const [pasted, setPasted] = useState("");
  const [pending, startTransition] = useTransition();
  const add = () =>
    startTransition(async () => {
      const result = toastResult(await importAlertEmail({ pasted }));
      if (!result.ok) return;
      toast(`${result.data.added} ${result.data.added === 1 ? "job" : "jobs"} added to Positions.`);
      setPasted("");
      router.refresh();
    });
  return (
    <details>
      <summary className="cursor-pointer underline underline-offset-2 hover:text-ink">Add the jobs in an alert email</summary>
      <div className="mt-2 flex max-w-[760px] flex-col gap-2">
        <Textarea
          label="Job alert email"
          hint="Paste an alert from LinkedIn, Indeed, InfoJobs, Tecnoempleo or another portal: the email itself, or its source (“Show original” in Gmail) so its links come too."
          rows={5}
          value={pasted}
          onChange={(event) => setPasted(event.target.value)}
        />
        <Button size="sm" className="self-start" aria-disabled={pending || !pasted.trim() || undefined} onClick={() => !pending && pasted.trim() && add()}>
          {pending ? "Adding…" : "Add jobs"}
        </Button>
      </div>
    </details>
  );
}
