import type { ConsoleTrendPoint } from "@/components/console/trend-chart";
import type { ContentResults, CreditMoney, FollowerSeries, SalesCredit, SalesWeek } from "@/lib/api/content-results";

/**
 * Pure helpers behind the Content results blocks (console redesign a3). No React, so they are unit tested.
 * Money arrives as strings in each currency's own decimals; it is shown in that currency and never added across two.
 */

/** "₹41,200.50" for one currency, "₹41,200.50 · $20.00" for several (largest first, as the api sends them), "" for none. */
export function moneyLabel(money: readonly CreditMoney[]): string {
  return money
    .map((m) => {
      const n = Number(m.amount);
      if (!Number.isFinite(n)) return "";
      const decimals = m.amount.includes(".") ? m.amount.split(".")[1].length : 0;
      try {
        return new Intl.NumberFormat("en-US", { style: "currency", currency: m.currency, minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(n);
      } catch {
        return `${m.currency} ${m.amount}`;
      }
    })
    .filter(Boolean)
    .join(" · ");
}

export const ordersLabel = (n: number): string => `${n} ${n === 1 ? "order" : "orders"}`;

/** The one currency a trend can be drawn in: the one with the most money across the weeks, or null for no sales. Two currencies are never plotted together. */
export function dominantCurrency(weeks: readonly SalesWeek[]): string | null {
  const total = new Map<string, number>();
  for (const w of weeks) for (const m of w.money) total.set(m.currency, (total.get(m.currency) ?? 0) + Number(m.amount));
  let best: string | null = null;
  for (const [c, v] of total) if (best === null || v > (total.get(best) ?? 0)) best = c;
  return best;
}

export interface SalesTrend {
  currency: string;
  points: ConsoleTrendPoint[];
  /** Other currencies that had sales and are not drawn. */
  omitted: string[];
}

/** Credited sales per week in the dominant currency, or null when no week had a credited order. */
export function salesTrend(weeks: readonly SalesWeek[]): SalesTrend | null {
  const currency = dominantCurrency(weeks);
  if (!currency) return null;
  const omitted = [...new Set(weeks.flatMap((w) => w.money.map((m) => m.currency)))].filter((c) => c !== currency);
  const points = weeks.map((w) => ({ date: w.weekStart, value: Number(w.money.find((m) => m.currency === currency)?.amount ?? 0) }));
  return { currency, points, omitted };
}

/**
 * The change in credited sales against the window before, only when both windows have orders in ONE shared currency (else a percentage would compare unlike things).
 * Returns the two figures for `deltaOf`, or null.
 */
export function salesComparable(now: SalesCredit, prev: SalesCredit | null): { now: number; prev: number } | null {
  if (!prev || now.money.length !== 1 || prev.money.length !== 1 || now.money[0].currency !== prev.money[0].currency) return null;
  return { now: Number(now.money[0].amount), prev: Number(prev.money[0].amount) };
}

/** What the Sales tile shows: a value with the order count, or the reason there is none. */
export type SalesTile = { kind: "value"; value: string; orders: number; compare: { now: number; prev: number } | null } | { kind: "na"; reason: string };

export function salesTile(r: Pick<ContentResults, "sales" | "salesReason">): SalesTile {
  if (!r.sales) return { kind: "na", reason: "Not available yet: no order has come from a Peakhour post link yet. Orders are credited once a post with a store link has sent a shopper" };
  const { now, prev } = r.sales;
  return { kind: "value", value: now.orders === 0 ? "0" : moneyLabel(now.money), orders: now.orders, compare: salesComparable(now, prev) };
}

/** "Not available yet: <reason>" from a reason the api sent, sentence-cased without a doubled full stop. */
export function naFromApi(reason: string): string {
  return `Not available yet: ${reason.replace(/\.+$/, "").replace(/^./, (c) => c.toLowerCase())}`;
}

/** The follower figure and change a tile shows, or the reason there is none (the api's, not a zero). */
export function followerTile(s: FollowerSeries | undefined, platformName: string): { value: number; change: number | null } | { na: string } {
  if (!s || s.latest === null) return { na: `Not available yet: ${platformName}'s follower count has not been read yet` };
  return { value: s.latest, change: s.change };
}
