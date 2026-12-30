/**
 * What the Console says about a discount that ends (owner-approved screens 2026-12-30). A discount for life says nothing.
 *
 * ★EVERY DATE AND AMOUNT IS THE API'S: this only words them. A figure that is missing means no sentence, never a date worked out here.
 */
import type { BillingInterval, BillingTerm } from "@/lib/billing-terms";
import { fmtNum } from "@/lib/number-format";
import { formatInBusinessZone } from "@/lib/zoned-format";

const LONG_DATE: Intl.DateTimeFormatOptions = { day: "numeric", month: "long", year: "numeric" };

const PER: Record<BillingInterval, string> = { month: "a month", quarter: "a quarter", year: "a year" };
const INTERVAL: Record<BillingTerm, BillingInterval> = { monthly: "month", quarterly: "quarter", yearly: "year" };

/** "£19.00 a month". */
export function priceAPeriod(amount: number, currency: string, per: BillingTerm | BillingInterval): string {
  const interval = per in INTERVAL ? INTERVAL[per as BillingTerm] : (per as BillingInterval);
  let money: string;
  try {
    money = fmtNum(amount, { style: "currency", currency });
  } catch {
    money = `${currency} ${amount}`;
  }
  return `${money} ${PER[interval] ?? PER.month}`;
}

/** "month" / "3 months" / "year" / "2 years": how long the price holds. Quarters are said in months. */
export function firstPeriods(terms: number, term: BillingTerm | BillingInterval): string {
  if (term === "yearly" || term === "year") return terms === 1 ? "year" : `${terms} years`;
  const months = term === "quarterly" || term === "quarter" ? terms * 3 : terms;
  return months === 1 ? "month" : `${months} months`;
}

export interface EndingQuote {
  discountDurationTerms?: number | null;
  discountFullPriceAt?: string;
  listAmount?: number;
}

/** "For your first 3 months. Then £19.00 a month from 30 March 2027." Null for a discount for life, no discount, or an older api. */
export function endingSentence(q: EndingQuote | null | undefined, currency: string, term: BillingTerm | BillingInterval): string | null {
  if (!q || typeof q.discountDurationTerms !== "number" || !q.discountFullPriceAt || typeof q.listAmount !== "number") return null;
  const from = formatInBusinessZone(q.discountFullPriceAt, undefined, LONG_DATE);
  if (!from) return null;
  return `For your first ${firstPeriods(q.discountDurationTerms, term)}. Then ${priceAPeriod(q.listAmount, currency, term)} from ${from}.`;
}

/** A held line's discount that has not ended yet, as `/v1/billing/summary` says it. */
export interface DiscountEnds {
  on: string;
  amount: number;
  currency: string;
  interval: BillingInterval;
}

export function endingNotice(d: DiscountEnds): { title: string; text: string } | null {
  const on = formatInBusinessZone(d.on, undefined, LONG_DATE);
  if (!on) return null;
  return { title: `Your discount ends on ${on}`, text: `From then you pay ${priceAPeriod(d.amount, d.currency, d.interval)}` };
}
