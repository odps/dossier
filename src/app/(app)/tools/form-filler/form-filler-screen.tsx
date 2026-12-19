"use client";

import { Bookmark, Copy } from "lucide-react";
import Link from "next/link";
import { useState, useSyncExternalStore, useTransition } from "react";

import { PageHeader } from "@/components/page-header";
import { toast, toastResult } from "@/components/toast";
import { Button, buttonClassName } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Toggle } from "@/components/ui/toggle";
import { copyText } from "@/lib/copy-text";
import { bookmarkletHref } from "@/lib/form-filler/bookmarklet";
import type { SavedAnswers } from "@/lib/form-filler/saved";

import { renewBookmarklet, saveFormAnswers, saveFormAutoFill } from "./actions";

const never = () => () => {};

const EEO_FIELDS: { key: "gender" | "ethnicity" | "disability" | "veteran"; label: string }[] = [
  { key: "gender", label: "Gender" },
  { key: "ethnicity", label: "Race or ethnicity" },
  { key: "disability", label: "Disability" },
  { key: "veteran", label: "Veteran status" },
];

/**
 * (Xperia fork) Form filler: the "Fill with Dossier" bookmarklet to put in
 * the bookmarks, and the answers saved for questions the profile doesn't
 * hold. How it works is in docs/form-filler.md.
 */
export function FormFillerScreen({ bookmarkletKey, saved, autoFill: initialAutoFill }: { bookmarkletKey: string; saved: SavedAnswers; /** Settings' formAutoFill is "approved". */ autoFill: boolean }) {
  const origin = useSyncExternalStore(never, () => window.location.origin, () => "");
  const [key, setKey] = useState(bookmarkletKey);
  const [answers, setAnswers] = useState(saved);
  const [confirming, setConfirming] = useState(false);
  const [autoFill, setAutoFill] = useState(initialAutoFill);
  const [busy, startTransition] = useTransition();
  const href = origin ? bookmarkletHref(origin, key) : "";

  const set = <K extends keyof SavedAnswers>(field: K, value: SavedAnswers[K]) => setAnswers((current) => ({ ...current, [field]: value }));
  const save = () => startTransition(async () => void toastResult(await saveFormAnswers(answers)));
  const changeAutoFill = (on: boolean) => {
    setAutoFill(on);
    void saveFormAutoFill({ formAutoFill: on ? "approved" : "ask" }).then((result) => {
      if (!toastResult(result).ok) setAutoFill(!on);
    });
  };
  const renew = () =>
    startTransition(async () => {
      const result = toastResult(await renewBookmarklet({}));
      if (result.ok) setKey(result.data);
    });

  return (
    <>
      <PageHeader
        title="Form filler"
        description="Fill application forms on company career sites from your profile: Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Personio, Teamtailor, Workday and plain forms in English or Spanish. You check every field and submit the form yourself."
      />
      <div className="flex max-w-[860px] flex-col gap-6 px-page pb-[72px]">
        <Card className="flex flex-col gap-4">
          <h2 className="text-field font-medium">1. Put the bookmarklet in your bookmarks</h2>
          <div className="flex flex-wrap items-center gap-3">
            {/* React refuses javascript: links, so the link's address is set on the element itself. */}
            <a
              ref={(node) => {
                if (node && href) node.setAttribute("href", href);
              }}
              className={buttonClassName("primary", "md", "cursor-grab")}
              title="Drag me to your bookmarks bar"
              onClick={(event) => {
                event.preventDefault();
                toast("Drag it to your bookmarks bar: it works on career sites, not here.");
              }}
            >
              <Bookmark size={15} aria-hidden="true" /> Fill with Dossier
            </a>
            <Button
              variant="secondary"
              disabled={!href}
              onClick={async () => toast((await copyText(href)) ? "Copied the bookmarklet. Paste it as a bookmark's address." : "That didn't copy.")}
            >
              <Copy size={14} aria-hidden="true" /> Copy the bookmarklet
            </Button>
          </div>
          <ul className="flex list-disc flex-col gap-1.5 pl-5 text-meta text-muted">
            <li>
              <strong className="text-ink">Chrome or Edge on a computer:</strong> show the bookmarks bar (Ctrl+Shift+B) and drag the button onto it.
            </li>
            <li>
              <strong className="text-ink">Chrome on Android:</strong> copy the bookmarklet, bookmark any page, edit that bookmark: name it “Fill with Dossier” and paste the copy as its address. To use it, open the form, type “Fill with Dossier” in the address bar and tap the bookmark in the suggestions.
            </li>
            <li>Allow pop-ups for the career site if the browser asks: the bookmarklet opens a Dossier window next to the form.</li>
            <li>
              <strong className="text-ink">Already in your bookmarks?</strong> If Dossier&apos;s window says yours is an older one, replace it once: the new one picks options in modern drop-down lists and Yes/No buttons, and can fill on its own after you validate. The old one still fills as it did.
            </li>
          </ul>
        </Card>

        <Card className="flex flex-col gap-3">
          <h2 className="text-field font-medium">2. On a career site</h2>
          <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-meta text-muted">
            <li>Open the application form, signed in to Dossier in the same browser, and click Fill with Dossier. From Ready to validate, Open the form takes you to it.</li>
            <li>A Dossier window shows the site that asked, the application it’s for (change it if it guessed wrong) and what goes in each field. Change anything, and draft the open questions with AI if you like: you read each draft.</li>
            <li>Click Fill. Fields Dossier filled turn green, the ones to check or fill yourself amber. Consent boxes, CAPTCHAs and sensitive questions are left to you.</li>
            <li>Check the form and submit it yourself. Dossier never submits, and doesn’t mark the application as sent.</li>
          </ol>
          <p className="text-meta text-muted">
            For a form the bookmarklet can’t fill,{" "}
            <Link className="text-link underline" href="/fill" target="_blank">
              open your answers to copy
            </Link>
            .
          </p>
        </Card>

        <Card className="flex flex-col gap-3">
          <Toggle
            label="Fill on its own after you validate"
            description={
              autoFill
                ? "When you open a form from Ready to validate, the bookmarklet fills it without another click: only on that employer’s own page, once, within 24 hours of validating, and only with a bookmarklet from this version. You still check it and submit it yourself."
                : "Off. The Dossier window always waits for you to click Fill."
            }
            checked={autoFill}
            onCheckedChange={changeAutoFill}
          />
        </Card>

        <Card className="flex flex-col gap-4">
          <div>
            <h2 className="text-field font-medium">Answers your profile doesn’t hold</h2>
            <p className="text-meta text-muted">Saved encrypted on this server and never exported. Left empty, Dossier leaves those questions for you on each form.</p>
          </div>
          <Input label="How did you hear about the job?" hint="Used when the form asks; for example “LinkedIn”." value={answers.howDidYouHear} maxLength={200} onChange={(event) => set("howDidYouHear", event.target.value)} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Select label="Are you authorized to work in the job’s country?" hint="One answer for every job: the window asks you to check it each time." value={answers.workAuthorization} onChange={(event) => set("workAuthorization", event.target.value as SavedAnswers["workAuthorization"])}>
              <option value="">Ask me on each form</option>
              <option value="yes">Yes</option>
              <option value="no">No</option>
            </Select>
            <Select label="Will you need visa sponsorship?" value={answers.sponsorship} onChange={(event) => set("sponsorship", event.target.value as SavedAnswers["sponsorship"])}>
              <option value="">Ask me on each form</option>
              <option value="yes">Yes</option>
              <option value="no">No</option>
            </Select>
          </div>
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-1 text-label font-medium">Diversity questions</legend>
            <p className="text-label text-muted">Dossier doesn’t touch these unless you write the answer to give, as the forms word it, for example “Decline to self-identify” or “Prefiero no decirlo”.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              {EEO_FIELDS.map((field) => (
                <Input key={field.key} label={field.label} value={answers[field.key]} maxLength={120} onChange={(event) => set(field.key, event.target.value)} />
              ))}
            </div>
          </fieldset>
          <div>
            <Button disabled={busy} onClick={save}>
              Save answers
            </Button>
          </div>
        </Card>

        <Card className="flex flex-col gap-3">
          <h2 className="text-field font-medium">A new bookmarklet</h2>
          <p className="text-meta text-muted">
            Each bookmarklet carries a key that tells Dossier it’s yours. If you think someone copied it, make a new one: the old ones stop working, and you replace yours in your bookmarks.
          </p>
          <div>
            <Button variant="danger-outline" disabled={busy} onClick={() => setConfirming(true)}>
              Make a new bookmarklet
            </Button>
          </div>
        </Card>
      </div>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Make a new bookmarklet?"
        description="The bookmarklets you have now stop working, on every device. Put the new one in your bookmarks afterwards."
        confirmLabel="Make a new one"
        onConfirm={renew}
      />
    </>
  );
}
