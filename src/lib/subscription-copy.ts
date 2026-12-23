/**
 * The words on Settings > Billing: one place, so each sentence is tested and says only what the rows say.
 * "Subscription", never "plan" (Plan belongs to Content). Peaks are shown to the nearest 5. Money is in the subscription's own billing currency.
 */
import type { InvoiceRow, SubscriptionCardView } from "@/lib/api/billing-settings";

type Plan = SubscriptionCardView["plan"];

/** A date in words, or null when it cannot be shown (the business zone is still being read, is unreadable or is not set): the sentence then drops or rewords the clause. */
export type DateText = (iso: string | null | undefined) => string | null;
export type MoneyText = (amount: number, currency: string) => string;

/** Peaks as the page shows them: the nearest 5. */
export const nearest5 = (n: number): number => Math.round(n / 5) * 5;

/** "Peakhour Growth · ₹4,999 a month", or the name alone when its price is not known (never a 0). */
export function priceLine(plan: Plan, money: MoneyText): string {
  if (plan.amount === null || !plan.currency) return plan.name;
  const per = plan.interval === "year" ? "a year" : "a month";
  return `${plan.name} · ${money(plan.amount, plan.currency)} ${per}`;
}

/** "Includes 25,000 Peaks a month, 50 GB of Drive and 5 team members": only what the catalog states, in a list that reads as a sentence. Null when it states none. */
export function includesLine(inc: SubscriptionCardView["includes"], number: (n: number) => string): string | null {
  const parts: string[] = [];
  if (inc.peaks !== null) parts.push(`${number(nearest5(inc.peaks))} Peaks a month`);
  if (inc.driveGb !== null) parts.push(`${number(inc.driveGb)} GB of Drive`);
  if (inc.seats !== null) parts.push(`${number(inc.seats)} team ${inc.seats === 1 ? "member" : "members"}`);
  if (parts.length === 0) return null;
  const last = parts.pop()!;
  return `Includes ${parts.length > 0 ? `${parts.join(", ")} and ${last}` : last}`;
}

/** "renews 1 Jan 2027", "ends 1 Jan 2027 and does not renew", or "billed after your trial"; null when no date is known. */
export function renewalText(plan: Plan, date: DateText): string | null {
  if (plan.status === "none") return null;
  if (plan.endsAt || plan.cancelAtPeriodEnd) {
    const d = plan.endsAt ? date(plan.endsAt) : null;
    return d ? `ends ${d} and does not renew` : "ends at the end of this period and does not renew";
  }
  if (plan.status === "trial") return plan.trialEndsAt ? (date(plan.trialEndsAt) ? `billed from ${date(plan.trialEndsAt)}` : "billed after your trial") : null;
  const renews = plan.renewsAt ? date(plan.renewsAt) : null;
  return renews ? `renews ${renews}` : null;
}

/** The trial note, in Billing and in the account menu: what the dates say, and nothing else. */
export function trialNote(card: Pick<SubscriptionCardView, "plan" | "trialEndedAt" | "startedAt">, date: DateText): string | null {
  const { plan } = card;
  if (plan.status === "trial") {
    const ends = plan.trialEndsAt ? date(plan.trialEndsAt) : null;
    // ★NO DATE, NO "ends on": a date that cannot be shown is left out of the sentence, never printed as "Zone not set"
    return ends ? `Free trial ends on ${ends}. Your subscription starts after it.` : "You are on the free trial. Your subscription starts after it.";
  }
  const ended = plan.trialEndedAt ?? card.trialEndedAt;
  if (!ended) return null;
  const endedOn = date(ended);
  const startedOn = card.startedAt ? date(card.startedAt) : null;
  if (plan.status === "active") return `${endedOn ? `Free trial ended on ${endedOn}.` : "Your free trial has ended."}${startedOn ? ` Your subscription started on ${startedOn}.` : ""}`;
  return `${endedOn ? `Free trial ended on ${endedOn}.` : "Your free trial has ended."} You have no subscription now.`;
}

export type PillTone = "ok" | "info" | "crit" | "high";

/** The word beside "Subscription". */
export function statusPill(plan: Plan): { label: string; tone: PillTone } {
  if (plan.status === "none") return { label: "No subscription", tone: "crit" };
  if (plan.endsAt || plan.cancelAtPeriodEnd) return { label: "Ending", tone: "high" };
  if (plan.status === "trial") return { label: "Free trial", tone: "info" };
  return { label: "Active", tone: "ok" };
}

/** The button that opens the existing subscription chooser. */
export function changeLabel(plan: Plan): string {
  return plan.status === "active" ? "Change subscription" : "Choose a subscription";
}

/** "Amounts include 18% GST." Only of tax that was really charged: a list of distinct rates, nothing when no invoice charged any. */
export function taxNote(rows: ReadonlyArray<Pick<InvoiceRow, "tax">>): string | null {
  const seen: string[] = [];
  for (const r of rows) {
    if (!r.tax) continue;
    // ★A MISSING RATE IS NEVER PRINTED AS "null%": the note names the tax alone ("Amounts include GST.")
    const text = typeof r.tax.ratePct === "number" && Number.isFinite(r.tax.ratePct) ? `${r.tax.ratePct}% ${r.tax.name}` : r.tax.name;
    if (!seen.includes(text)) seen.push(text);
  }
  if (seen.length === 0) return null;
  return seen.length === 1 ? `Amounts include ${seen[0]}.` : `Amounts include tax at the rate each invoice shows (${seen.join(", ")}).`;
}

/**
 * An invoice's status in words and tone, from the invoice's OWN status. "Void" only for a void invoice; an issued invoice is "Paid" when the api says it was paid and "To pay" when it
 * does not (never "Void": nothing was cancelled); a status we do not know is shown as it is, not guessed.
 */
export function invoiceStatus(r: { status: string; paid?: boolean }): { label: string; tone: "ok" | "med" | "crit" } {
  if (r.status === "void") return { label: "Void", tone: "crit" };
  if (r.status === "issued") return r.paid === true ? { label: "Paid", tone: "ok" } : { label: "To pay", tone: "med" };
  return { label: r.status ? r.status.charAt(0).toUpperCase() + r.status.slice(1) : "Unknown", tone: "med" };
}

/**
 * Money that never throws, ALWAYS TWO DECIMALS (an invoice amount is exact money: 1,180.00, never 1,180): the merchant's number format in the invoice's currency, and when the currency is missing or not one `Intl` knows (a throw in a render takes the whole page down), the
 * code and the amount ("XYZ 12.50"), and with no amount at all, a dash. A string amount ("1180.00") is read as a number.
 */
export function safeMoney(amount: unknown, currency: unknown, format: (n: number, o?: Intl.NumberFormatOptions) => string): string {
  const n = typeof amount === "number" ? amount : typeof amount === "string" && amount.trim() !== "" ? Number(amount) : NaN;
  if (!Number.isFinite(n)) return "-";
  const code = typeof currency === "string" ? currency.trim().toUpperCase() : "";
  if (/^[A-Z]{3}$/.test(code)) {
    try {
      return format(n, { style: "currency", currency: code, minimumFractionDigits: 2, maximumFractionDigits: 2 });
    } catch {
      return `${code} ${n.toFixed(2)}`;
    }
  }
  return code ? `${code} ${n.toFixed(2)}` : n.toFixed(2);
}
