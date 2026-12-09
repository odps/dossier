"use client";

import { useState, useTransition } from "react";

import { useTrackSave } from "@/components/save-tracker";
import { toastResult } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { EMPTY_PREFERENCES, formatSalary, type JobPreferences } from "@/lib/job-preferences";

import { saveProfileTargetsAction, saveWorkDetails } from "./actions";

// Xperia fork: what forms and recruiters ask that a resume doesn't say
// (src/lib/job-preferences.ts). The links and work details are the person's,
// in Basics for every profile; the target roles and the salary expectation
// are each profile's own, under "Jobs it's for".

/** "45000", "45.000" or "45k" as a whole number; null when empty or unreadable. */
function amountFrom(text: string): number | null {
  const trimmed = text.trim().toLowerCase();
  if (!trimmed) return null;
  const thousands = trimmed.endsWith("k");
  const digits = Number((thousands ? trimmed.slice(0, -1) : trimmed).replace(/[\s.,]/g, ""));
  if (!Number.isFinite(digits)) return null;
  return Math.round(thousands ? digits * 1000 : digits);
}

const COMMON_CURRENCIES = ["EUR", "USD", "GBP", "CHF", "SEK", "NOK", "DKK", "PLN"];

/**
 * Links (GitHub, portfolio), notice period, availability, work permit and
 * driving licence, saved with Save to every profile, as they're about the
 * person.
 */
export function WorkDetailsCard({ preferences, onSaved }: { preferences: JobPreferences | undefined; onSaved: (next: JobPreferences) => void }) {
  const initial = preferences ?? EMPTY_PREFERENCES;
  const [githubUrl, setGithubUrl] = useState(initial.githubUrl);
  const [portfolioUrl, setPortfolioUrl] = useState(initial.portfolioUrl);
  const [noticePeriod, setNoticePeriod] = useState(initial.noticePeriod);
  const [availableFrom, setAvailableFrom] = useState(initial.availableFrom ?? "");
  const [eu, setEu] = useState(initial.workPermit.eu);
  const [countries, setCountries] = useState(initial.workPermit.countries.join(", "));
  const [needsSponsorship, setNeedsSponsorship] = useState(initial.workPermit.needsSponsorship);
  const [licence, setLicence] = useState(initial.drivingLicence.held === null ? "" : initial.drivingLicence.held ? "yes" : "no");
  const [licenceType, setLicenceType] = useState(initial.drivingLicence.type);
  const [saving, startSaving] = useTransition();
  const track = useTrackSave();

  const save = () =>
    startSaving(async () => {
      const details = {
        githubUrl,
        portfolioUrl,
        noticePeriod,
        availableFrom: availableFrom || null,
        workPermit: { eu, countries: countries.split(/[,;\n]/).map((country) => country.trim()).filter(Boolean), needsSponsorship },
        drivingLicence: { held: licence === "" ? null : licence === "yes", type: licence === "yes" ? licenceType.trim() : "" },
      };
      const result = toastResult(await track(saveWorkDetails(details)));
      if (!result.ok) return;
      setGithubUrl(result.data.githubUrl);
      setPortfolioUrl(result.data.portfolioUrl);
      onSaved({ ...initial, ...details, ...result.data });
    });

  return (
    <Card className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h3 className="text-[15px] font-medium">Links and work details</h3>
        <p className="text-meta text-pretty text-muted">
          What application forms and recruiters often ask. The same for every profile. Answers to forms and replies to recruiters can use them; they never go on a resume unless you add them.
        </p>
      </div>
      <div className="grid grid-cols-1 gap-x-[18px] gap-y-5 sm:grid-cols-2">
        <Input label="GitHub" placeholder="github.com/johndoe" value={githubUrl} onChange={(event) => setGithubUrl(event.target.value)} autoComplete="url" />
        <Input label="Portfolio" placeholder="johndoe.example.com/work" value={portfolioUrl} onChange={(event) => setPortfolioUrl(event.target.value)} autoComplete="url" />
        <Input label="Notice period" placeholder="e.g. 1 month, or 15 days" value={noticePeriod} onChange={(event) => setNoticePeriod(event.target.value)} />
        <Input label="Available from" type="date" value={availableFrom} onChange={(event) => setAvailableFrom(event.target.value)} />
      </div>
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-sm font-medium">Work permit</legend>
        <Checkbox label="I can work anywhere in the EU/EEA" checked={eu} onChange={(event) => setEu(event.target.checked)} />
        <Input label="Other countries I can work in" hint="Separated by commas" placeholder="United Kingdom, Switzerland" value={countries} onChange={(event) => setCountries(event.target.value)} />
        <Checkbox label="I need visa sponsorship anywhere else" checked={needsSponsorship} onChange={(event) => setNeedsSponsorship(event.target.checked)} />
      </fieldset>
      <div className="grid grid-cols-1 gap-x-[18px] gap-y-5 sm:grid-cols-2">
        <Select label="Driving licence" value={licence} onChange={(event) => setLicence(event.target.value)}>
          <option value="">Not saying</option>
          <option value="yes">Yes</option>
          <option value="no">No</option>
        </Select>
        {licence === "yes" && <Input label="Licence class" placeholder="e.g. B" value={licenceType} onChange={(event) => setLicenceType(event.target.value)} />}
      </div>
      <div>
        <Button size="sm" aria-disabled={saving || undefined} onClick={() => !saving && save()}>
          {saving ? "Saving…" : "Save"}
        </Button>
      </div>
    </Card>
  );
}

/** The roles this profile is after and the salary it expects, gross a year. */
export function TargetsField({ profileId, preferences, onSaved }: { profileId: string; preferences: JobPreferences | undefined; onSaved: (next: JobPreferences) => void }) {
  const initial = preferences ?? EMPTY_PREFERENCES;
  const [roles, setRoles] = useState(initial.targetRoles.join("\n"));
  const [min, setMin] = useState(initial.salaryExpectationMin?.toString() ?? "");
  const [target, setTarget] = useState(initial.salaryExpectationTarget?.toString() ?? "");
  const [currency, setCurrency] = useState(initial.salaryCurrency || "EUR");
  const [saving, startSaving] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const track = useTrackSave();

  const save = () =>
    startSaving(async () => {
      const targets = {
        targetRoles: roles.split("\n").map((role) => role.trim()).filter(Boolean),
        salaryExpectationMin: amountFrom(min),
        salaryExpectationTarget: amountFrom(target),
        salaryCurrency: amountFrom(min) === null && amountFrom(target) === null ? "" : currency,
      };
      const result = await track(saveProfileTargetsAction({ profileId, ...targets }));
      setError(result.ok ? null : (result.fieldErrors?.salaryExpectationTarget?.[0] ?? null));
      if (!toastResult(result).ok) return;
      onSaved({ ...initial, ...targets });
    });

  const saved = formatSalary(initial.salaryExpectationMin, initial.salaryExpectationTarget, initial.salaryCurrency);
  return (
    <fieldset className="flex flex-col gap-4">
      <legend className="mb-1 text-[15px] font-medium">Roles and salary</legend>
      <p className="text-meta text-pretty text-muted">
        The job titles this profile is after, as postings write them, and the gross yearly salary it expects. Answers to forms and recruiters use them when asked.
      </p>
      <Textarea label="Target roles" hint="One per line, e.g. Product Manager" rows={3} value={roles} onChange={(event) => setRoles(event.target.value)} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_8rem]">
        <Input label="The least you'd take" inputMode="numeric" placeholder="e.g. 45000" value={min} onChange={(event) => setMin(event.target.value)} />
        <Input label="What you aim for" inputMode="numeric" placeholder="e.g. 52000" value={target} error={error ?? undefined} onChange={(event) => setTarget(event.target.value)} />
        <Select label="Currency" value={currency} onChange={(event) => setCurrency(event.target.value)}>
          {[...new Set([...COMMON_CURRENCIES, currency])].map((code) => (
            <option key={code} value={code}>
              {code}
            </option>
          ))}
        </Select>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" variant="secondary" aria-disabled={saving || undefined} onClick={() => !saving && save()}>
          {saving ? "Saving…" : "Save"}
        </Button>
        <p role="status" className="text-meta text-muted">
          {saved ? `Expects ${saved} gross a year.` : "No salary expectation yet."}
        </p>
      </div>
    </fieldset>
  );
}
