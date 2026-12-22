/**
 * The words on Settings > Billing: one place, so each sentence is tested and says only what the rows say.
 * "Subscription", never "plan" (Plan belongs to Content). Peaks are shown to the nearest 5. Money is in the subscription's own billing currency.
 */
import type { InvoiceRow, SubscriptionCardView } from "@/lib/api/billing-settings";

type Plan = SubscriptionCardView["plan"];

export type DateText = (iso: string | null | undefined) => string;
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
  if (plan.endsAt || plan.cancelAtPeriodEnd) return plan.endsAt ? `ends ${date(plan.endsAt)} and does not renew` : "ends at the end of this period and does not renew";
  if (plan.status === "trial") return plan.trialEndsAt ? `billed from ${date(plan.trialEndsAt)}` : null;
  return plan.renewsAt ? `renews ${date(plan.renewsAt)}` : null;
}

/** The trial note, in Billing and in the account menu: what the dates say, and nothing else. */
export function trialNote(card: Pick<SubscriptionCardView, "plan" | "trialEndedAt" | "startedAt">, date: DateText): string | null {
  const { plan } = card;
  if (plan.status === "trial") {
    return plan.trialEndsAt ? `Free trial ends on ${date(plan.trialEndsAt)}. Your subscription starts after it.` : "You are on the free trial.";
  }
  const ended = plan.trialEndedAt ?? card.trialEndedAt;
  if (!ended) return null;
  if (plan.status === "active") return `Free trial ended on ${date(ended)}.${card.startedAt ? ` Your subscription started on ${date(card.startedAt)}.` : ""}`;
  return `Free trial ended on ${date(ended)}. You have no subscription now.`;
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
    const text = `${r.tax.ratePct}% ${r.tax.name}`;
    if (!seen.includes(text)) seen.push(text);
  }
  if (seen.length === 0) return null;
  return seen.length === 1 ? `Amounts include ${seen[0]}.` : `Amounts include tax at the rate each invoice shows (${seen.join(", ")}).`;
}
