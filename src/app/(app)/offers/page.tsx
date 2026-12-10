import { HandCoins } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { buttonClassName } from "@/components/ui/button";
import { formatDay } from "@/lib/dates";
import { formatSalary } from "@/lib/job-preferences";
import { grossAnnual } from "@/lib/offer-salary";
import { prisma } from "@/lib/prisma";
import { statusInfo } from "@/lib/status";

export const metadata: Metadata = { title: "Compare offers" };

const amount = (value: number | null, currency: string) => (value === null ? "–" : formatSalary(value, null, currency));

/**
 * Offers side by side (Xperia fork): every application with an offer that
 * isn't archived, normalised to gross a year (the middle of a range, with
 * the variable part apart and how many payments it comes in), with the
 * start date, holidays, office and Decide by. Offers in another currency
 * aren't converted: the total says which.
 */
export default async function OffersPage() {
  const offers = await prisma.offer.findMany({
    where: { application: { archivedAt: null, awaitingReview: false } },
    orderBy: { updatedAt: "desc" },
    include: { application: { select: { id: true, role: true, title: true, company: true, status: true } } },
  });
  const rows = offers.map((offer) => ({ offer, ...grossAnnual(offer) }));
  // The highest total per currency is marked.
  const best = new Map<string, number>();
  for (const row of rows) if (row.total !== null) best.set(row.offer.salaryCurrency, Math.max(best.get(row.offer.salaryCurrency) ?? 0, row.total));

  const lines: [string, (row: (typeof rows)[number]) => string][] = [
    ["Status", (row) => statusInfo(row.offer.application.status).label],
    ["As they wrote it", (row) => row.offer.salary || "–"],
    ["Base, gross a year", (row) => formatSalary(row.offer.salaryMin, row.offer.salaryMax, row.offer.salaryCurrency) || "–"],
    ["Variable or bonus", (row) => amount(row.offer.bonus, row.offer.salaryCurrency)],
    ["Payments", (row) => (row.offer.salaryPayments ? `${row.offer.salaryPayments} of ${amount(row.perPayment, row.offer.salaryCurrency)}` : "–")],
    ["Starts", (row) => (row.offer.startDate ? formatDay(row.offer.startDate, "UTC") : "–")],
    ["Holidays", (row) => row.offer.holidays || "–"],
    ["Office", (row) => row.offer.office || "–"],
    ["Decide by", (row) => (row.offer.decideBy ? formatDay(row.offer.decideBy, "UTC") : "–")],
  ];

  return (
    <>
      <PageHeader title="Compare offers" description="Each offer as gross a year: the middle of a range, plus the variable part. Fill in the figures on an offer to compare it here." />
      <div className="px-page pb-20">
        {rows.length === 0 ? (
          <EmptyState
            icon={HandCoins}
            title="No offers yet."
            action={
              <Link href="/applications?status=offer" className={buttonClassName("secondary")}>
                Applications at Offer
              </Link>
            }
          >
            When one comes, add its figures on its application, and they&apos;re lined up here side by side.
          </EmptyState>
        ) : (
          <div className="overflow-x-auto rounded-panel border border-line-card bg-card shadow-card">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="border-b border-line text-left">
                  <th scope="col" className="w-44 px-5 py-4 font-normal text-muted">
                    <span className="sr-only">Detail</span>
                  </th>
                  {rows.map(({ offer }) => (
                    <th key={offer.id} scope="col" className="px-5 py-4 align-bottom font-medium">
                      <Link href={`/applications/${offer.application.id}`} className="text-ink underline-offset-2 hover:underline">
                        {offer.application.company.trim() || offer.application.role.trim() || offer.application.title.trim() || "Untitled application"}
                      </Link>
                      <span className="block text-meta font-normal text-muted">{offer.application.role.trim() || offer.application.title.trim()}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-line">
                  <th scope="row" className="px-5 py-3 text-left font-normal text-muted">
                    Total, gross a year
                  </th>
                  {rows.map((row) => (
                    <td key={row.offer.id} className="px-5 py-3 font-serif text-[22px] tabular-nums">
                      {amount(row.total, row.offer.salaryCurrency)}
                      {row.total !== null && rows.length > 1 && best.get(row.offer.salaryCurrency) === row.total && (
                        <span className="ml-2 align-middle font-sans text-meta text-success">Highest</span>
                      )}
                    </td>
                  ))}
                </tr>
                {lines.map(([label, value]) => (
                  <tr key={label} className="border-b border-line last:border-b-0">
                    <th scope="row" className="px-5 py-3 text-left font-normal text-muted">
                      {label}
                    </th>
                    {rows.map((row) => (
                      <td key={row.offer.id} className="px-5 py-3 tabular-nums">
                        {value(row)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {new Set(rows.filter((row) => row.total !== null).map((row) => row.offer.salaryCurrency)).size > 1 && (
          <p className="pt-3 text-meta text-muted">These offers are in different currencies, so their totals aren&apos;t converted: compare them with today&apos;s rate.</p>
        )}
      </div>
    </>
  );
}
