import { salaryAmounts } from "@/lib/salary-range";

// Xperia fork: an offer's salary as figures (Offer.salaryMin … bonus), next
// to the text as they wrote it, so offers compare on the same footing: gross
// a year, with how many payments it comes in (12, or 14 in Spain) and the
// variable part apart.

export type OfferFigures = {
  /** Gross a year, the least and the most; the same for one figure. */
  salaryMin: number | null;
  salaryMax: number | null;
  /** ISO 4217, "EUR"; "" when not said. */
  salaryCurrency: string;
  /** 12, 14…; null when not said. */
  salaryPayments: number | null;
  /** Variable pay or bonus a year, gross, at target. */
  bonus: number | null;
};

export const NO_FIGURES: OfferFigures = { salaryMin: null, salaryMax: null, salaryCurrency: "", salaryPayments: null, bonus: null };

const CURRENCY_SIGNS: [RegExp, string][] = [
  [/€|\beur(os?)?\b/i, "EUR"],
  [/£|\bgbp\b/i, "GBP"],
  [/\$|\busd\b/i, "USD"],
  [/\bchf\b/i, "CHF"],
];

/** A first guess from the salary as they wrote it ("€45.000–50.000 brutos, 14 pagas"), for the form to start from. */
export function figuresFromText(text: string): OfferFigures {
  const amounts = salaryAmounts(text);
  const payments = /\b(12|14|15)\s*(pagas|payments|pays)\b/i.exec(text);
  return {
    salaryMin: amounts[0] ?? null,
    salaryMax: amounts[1] ?? amounts[0] ?? null,
    salaryCurrency: CURRENCY_SIGNS.find(([sign]) => sign.test(text))?.[1] ?? "",
    salaryPayments: payments ? Number(payments[1]) : null,
    bonus: null,
  };
}

/**
 * The offer normalised to gross a year: the base (the middle of a range),
 * what one payment is, and the total with the variable part; null figures
 * when there's no base.
 */
export function grossAnnual(offer: OfferFigures): { base: number | null; perPayment: number | null; total: number | null } {
  const { salaryMin: min, salaryMax: max } = offer;
  const base = min !== null && max !== null ? Math.round((min + max) / 2) : (min ?? max);
  if (base === null) return { base: null, perPayment: null, total: null };
  return {
    base,
    perPayment: offer.salaryPayments ? Math.round(base / offer.salaryPayments) : null,
    total: base + (offer.bonus ?? 0),
  };
}
