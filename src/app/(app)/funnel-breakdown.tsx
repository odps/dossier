"use client";

import { useState } from "react";

import { SegmentedControl } from "@/components/ui/segmented-control";
import { BREAKDOWNS, type BreakdownKey, type DashboardFigures } from "@/lib/dashboard";

const percent = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "–");
const days = (value: number | null) => (value === null ? "–" : `${value % 1 === 0 ? value : value.toFixed(1)} ${value === 1 ? "day" : "days"}`);

/**
 * The funnel broken down (Xperia fork): the period's sent applications by
 * channel, portal, who made them or profile, with how many heard back,
 * reached an interview and an offer, and the median days to a first answer.
 */
export function FunnelBreakdown({ figures }: { figures: Pick<DashboardFigures, "breakdowns" | "medianDaysToResponse" | "answered"> }) {
  const [by, setBy] = useState<BreakdownKey>("channel");
  const rows = figures.breakdowns[by];
  return (
    <section aria-labelledby="breakdown-heading" className="flex flex-col gap-4 rounded-panel border border-line-card bg-card p-7">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="breakdown-heading" className="text-[15px] font-medium">
            What works
          </h2>
          <p className="text-meta text-muted">
            {figures.medianDaysToResponse === null
              ? "No answers yet to time."
              : `Half of the ${figures.answered === 1 ? "answer" : `${figures.answered} answers`} came within ${days(figures.medianDaysToResponse)} of sending.`}
          </p>
        </div>
        <SegmentedControl aria-label="Break down by" size="sm" options={BREAKDOWNS} value={by} onValueChange={setBy} />
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-muted">Nothing sent in this period yet.</p>
      ) : (
        // Focusable, so a keyboard can scroll it when it is wider than a phone (WCAG 2.1.1).
        <div tabIndex={0} role="region" aria-label="What works, in figures" className="overflow-x-auto rounded-control">
          <table className="w-full text-sm tabular-nums">
            <thead>
              <tr className="text-left text-label text-muted">
                <th scope="col" className="py-1.5 pr-3 font-normal">
                  {BREAKDOWNS.find((entry) => entry.value === by)?.label}
                </th>
                <th scope="col" className="px-3 py-1.5 text-right font-normal">
                  Sent
                </th>
                <th scope="col" className="px-3 py-1.5 text-right font-normal">
                  Heard back
                </th>
                <th scope="col" className="px-3 py-1.5 text-right font-normal">
                  Interview
                </th>
                <th scope="col" className="px-3 py-1.5 text-right font-normal">
                  Offer
                </th>
                <th scope="col" className="py-1.5 pl-3 text-right font-normal">
                  First answer
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.label} className="border-t border-line">
                  <th scope="row" className="py-2 pr-3 text-left font-normal">
                    {row.label}
                  </th>
                  <td className="px-3 py-2 text-right">{row.sent}</td>
                  <td className="px-3 py-2 text-right">{percent(row.heardBack, row.sent)}</td>
                  <td className="px-3 py-2 text-right">{percent(row.interview, row.sent)}</td>
                  <td className="px-3 py-2 text-right">{percent(row.offer, row.sent)}</td>
                  <td className="py-2 pl-3 text-right">{days(row.medianDays)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
