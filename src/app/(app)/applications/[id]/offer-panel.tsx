"use client";

import Link from "next/link";
import { useState, useTransition } from "react";

import { toastResult } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/cn";
import { daysUntilCalendarDate, formatDay } from "@/lib/dates";
import { FLAG_SOON_DAYS } from "@/lib/application-flag";
import { formatSalary } from "@/lib/job-preferences";
import type { MessageKind } from "@/lib/message-draft";
import { figuresFromText, grossAnnual, type OfferFigures } from "@/lib/offer-salary";
import { rangePosition } from "@/lib/salary-range";

import { saveOffer } from "./actions";

/** The offer as the page has it (E30-7); dates as YYYY-MM-DD. */
export type OfferView = {
  salary: string;
  decideBy: string | null;
  startDate: string | null;
  holidays: string;
  office: string;
  /** Read from their offer email. */
  fromEmail: boolean;
  /** Xperia fork: the salary as figures, gross a year; absent before them. */
  figures?: OfferFigures;
};

/** "45,000–50,000 EUR gross a year · 14 payments of 3,393 · 5,000 variable" (Xperia fork); "" without figures. */
function figuresSummary(figures: OfferFigures | undefined): string {
  if (!figures) return "";
  const base = formatSalary(figures.salaryMin, figures.salaryMax, figures.salaryCurrency);
  if (!base) return "";
  const { perPayment } = grossAnnual(figures);
  return [
    `${base} gross a year`,
    figures.salaryPayments && perPayment ? `${figures.salaryPayments} payments of ${perPayment.toLocaleString("en-US")}` : "",
    figures.bonus ? `${figures.bonus.toLocaleString("en-US")} variable` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

/** "45000", "45.000" or "45k" as a whole number; null when empty or unreadable. */
function amountFrom(text: string): number | null {
  const trimmed = text.trim().toLowerCase();
  if (!trimmed) return null;
  const thousands = trimmed.endsWith("k");
  const digits = Number((thousands ? trimmed.slice(0, -1) : trimmed).replace(/[\s.,]/g, ""));
  return Number.isFinite(digits) ? Math.round(thousands ? digits * 1000 : digits) : null;
}

const day = (iso: string) => new Date(`${iso}T00:00:00Z`);

/**
 * The Offer column (E30-7, design 4e): the salary in serif, where it falls
 * on the posted range, Starts, Holidays, Office and Decide by, editable,
 * and the three answers, each drafted on its click.
 */
export function OfferPanel({
  applicationId,
  offer,
  postedSalary,
  drafting,
  aiReady,
  onDraft,
  fitLine,
  onShowFit,
}: {
  applicationId: string;
  offer: OfferView | null;
  postedSalary: string;
  /** An answer is being drafted. */
  drafting: boolean;
  aiReady: boolean;
  onDraft: (kind: Exclude<MessageKind, "follow-up">) => void;
  fitLine: string;
  onShowFit: () => void;
}) {
  const [editing, setEditing] = useState(offer === null);
  const range = offer ? rangePosition(postedSalary, offer.salary) : null;
  const soon = offer?.decideBy ? daysUntilCalendarDate(day(offer.decideBy), new Date(), "UTC") <= FLAG_SOON_DAYS : false;
  const rows: [string, string, boolean?][] = offer
    ? [
        ["Starts", offer.startDate ? formatDay(day(offer.startDate), "UTC") : ""],
        ["Holidays", offer.holidays],
        ["Office", offer.office],
        ["Decide by", offer.decideBy ? formatDay(day(offer.decideBy), "UTC") : "", soon],
      ]
    : [];

  return (
    <div className="flex flex-col gap-[18px]">
      <section aria-labelledby="the-offer" className="flex flex-col gap-3 rounded-card border border-line-card bg-card px-4 py-4">
        <p id="the-offer" className="flex items-center gap-2 text-[12.5px] text-muted">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-status-offer" />
          The offer{offer?.fromEmail && " · read from their email"}
        </p>
        {editing ? (
          <OfferForm applicationId={applicationId} offer={offer} onDone={() => setEditing(false)} />
        ) : (
          <>
            <p className="font-serif text-[36px] leading-none">{offer?.salary || "No salary yet"}</p>
            {figuresSummary(offer?.figures) && <p className="text-meta text-muted">{figuresSummary(offer?.figures)}</p>}
            {range && (
              <div className="flex flex-col gap-1">
                <div className="relative h-1.5 rounded-full bg-track" role="img" aria-label={`Posted range ${postedSalary}; the offer is ${Math.round(range.at * 100)}% of the way up`}>
                  <span className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card bg-primary" style={{ left: `${range.at * 100}%` }} />
                </div>
                <p className="flex justify-between text-meta text-muted">
                  <span>Posted {postedSalary}</span>
                </p>
              </div>
            )}
            <dl className="grid grid-cols-[88px_1fr] gap-x-3 gap-y-1.5 text-[13.5px]">
              {rows.map(([label, value, warn]) => (
                <div key={label} className="contents">
                  <dt className="text-muted">{label}</dt>
                  <dd className={cn(warn && "text-warning")}>{value || <span className="text-muted">Not said</span>}</dd>
                </div>
              ))}
            </dl>
            <p className="flex flex-wrap gap-x-4 text-[12.5px]">
              <button type="button" className="text-link underline-offset-2 hover:underline" onClick={() => setEditing(true)}>
                Edit the offer
              </button>
              {/* Xperia fork: offers side by side, gross a year. */}
              <Link href="/offers" className="text-link underline-offset-2 hover:underline">
                Compare offers
              </Link>
            </p>
          </>
        )}
      </section>

      <div className="flex flex-col items-stretch gap-2" aria-busy={drafting || undefined}>
        <Button aria-disabled={drafting || !aiReady || undefined} onClick={() => !drafting && onDraft("accept")}>
          {drafting ? "Drafting…" : "Draft an acceptance"}
        </Button>
        <Button variant="secondary" aria-disabled={drafting || !aiReady || undefined} onClick={() => !drafting && onDraft("more")}>
          Ask for more
        </Button>
        <button
          type="button"
          aria-disabled={drafting || !aiReady || undefined}
          onClick={() => !drafting && onDraft("decline")}
          className="min-h-[34px] rounded-control px-3 text-sm font-medium text-danger hover:bg-hover hover:text-error-strong aria-disabled:cursor-not-allowed aria-disabled:opacity-60"
        >
          Decline politely
        </button>
        <p className="text-meta text-muted">Each drafts an answer for you to read first. Nothing is sent without you.</p>
      </div>

      <p className="border-t border-line pt-4 text-[13.5px]">
        {fitLine}
        {" · "}
        <button type="button" className="text-link underline-offset-2 hover:underline" onClick={onShowFit}>
          Show
        </button>
      </p>
    </div>
  );
}

/** The offer's details, by hand. */
function OfferForm({ applicationId, offer, onDone }: { applicationId: string; offer: OfferView | null; onDone: () => void }) {
  const [salary, setSalary] = useState(offer?.salary ?? "");
  const [startDate, setStartDate] = useState(offer?.startDate ?? "");
  const [decideBy, setDecideBy] = useState(offer?.decideBy ?? "");
  const [holidays, setHolidays] = useState(offer?.holidays ?? "");
  const [office, setOffice] = useState(offer?.office ?? "");
  // Xperia fork: the figures, starting from a guess at the text when there are none yet.
  const start = offer?.figures && (offer.figures.salaryMin !== null || offer.figures.salaryMax !== null) ? offer.figures : figuresFromText(offer?.salary ?? "");
  const [min, setMin] = useState(start.salaryMin?.toString() ?? "");
  const [max, setMax] = useState(start.salaryMax?.toString() ?? "");
  const [currency, setCurrency] = useState(start.salaryCurrency || "EUR");
  const [payments, setPayments] = useState(start.salaryPayments?.toString() ?? "");
  const [bonus, setBonus] = useState(offer?.figures?.bonus?.toString() ?? "");
  const [errors, setErrors] = useState<Partial<Record<string, string[]>>>({});
  const [saving, startSaving] = useTransition();
  const save = () =>
    startSaving(async () => {
      const salaryMin = amountFrom(min);
      const salaryMax = amountFrom(max) ?? salaryMin;
      const figures = {
        salaryMin,
        salaryMax,
        salaryCurrency: salaryMin === null && salaryMax === null ? "" : currency,
        salaryPayments: payments ? Number(payments) : null,
        bonus: amountFrom(bonus),
      };
      const result = await saveOffer({ id: applicationId, salary, startDate: startDate || null, decideBy: decideBy || null, holidays, office, figures });
      setErrors(result.ok ? {} : (result.fieldErrors ?? {}));
      if (toastResult(result).ok) onDone();
    });
  return (
    <div role="group" aria-label="The offer's details" className="flex flex-col gap-3">
      <Input label="Salary" value={salary} placeholder="e.g. €82,000 a year" onChange={(event) => setSalary(event.target.value)} />
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-[12.5px] text-muted">Gross a year, as figures, to compare offers</legend>
        <div className="grid grid-cols-2 gap-2">
          <Input label="From" inputMode="numeric" value={min} placeholder="45000" onChange={(event) => setMin(event.target.value)} />
          <Input label="To" inputMode="numeric" value={max} placeholder="Same" error={errors.figures?.[0]} onChange={(event) => setMax(event.target.value)} />
          <Input label="Currency" value={currency} maxLength={3} onChange={(event) => setCurrency(event.target.value.toUpperCase())} />
          <Select label="Payments" value={payments} onChange={(event) => setPayments(event.target.value)}>
            <option value="">Not said</option>
            <option value="12">12 a year</option>
            <option value="14">14 a year</option>
            <option value="15">15 a year</option>
          </Select>
        </div>
        <Input label="Variable or bonus a year" inputMode="numeric" value={bonus} placeholder="e.g. 5000" onChange={(event) => setBonus(event.target.value)} />
      </fieldset>
      <Input label="Starts" type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
      <Input label="Holidays" value={holidays} placeholder="e.g. 27 days" onChange={(event) => setHolidays(event.target.value)} />
      <Input label="Office" value={office} placeholder="e.g. Hybrid, 3 days in Amsterdam" onChange={(event) => setOffice(event.target.value)} />
      <Input label="Decide by" type="date" value={decideBy} onChange={(event) => setDecideBy(event.target.value)} />
      <div className="flex gap-2">
        <Button size="sm" aria-disabled={saving || undefined} onClick={() => !saving && save()}>
          Save
        </Button>
        {offer && (
          <Button variant="text" size="sm" onClick={onDone}>
            Cancel
          </Button>
        )}
      </div>
    </div>
  );
}
