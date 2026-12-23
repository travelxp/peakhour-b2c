import { fmtNum } from "./number-format";
import type { ConsoleTrendPoint } from "@/components/console/trend-chart";
import { contentChannelKey } from "@/lib/content-console";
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
        return fmtNum(n, { style: "currency", currency: m.currency, minimumFractionDigits: decimals, maximumFractionDigits: decimals });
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
  if (!r.sales) return { kind: "na", reason: "Not available yet: no order has come from a Peakhour post link yet" };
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

/** Why a figure has no number in a channel's row of the table: said in the cell, never as a 0. */
export const NOT_COUNTED = "Not counted";

export type ChannelCell = { kind: "number"; value: number } | { kind: "money"; sales: SalesCredit } | { kind: "none"; text: string } | { kind: "loading" } | { kind: "error" };

/**
 * One channel's Leads cell. A real 0 is said once the api counts leads for that app; an app that does not count them (a newsletter, TikTok, Threads) is "Not counted"; a read that failed
 * is an error, not a 0.
 */
export function leadsCell(r: Pick<ContentResults, "leads" | "leadsFailed"> | undefined, failed: boolean, channel: string): ChannelCell {
  if (failed) return { kind: "error" };
  if (!r) return { kind: "loading" };
  // the api answered, but its leads read failed: an error with a retry, never "Not counted" (that is for an app nothing counts leads for)
  if (r.leadsFailed) return { kind: "error" };
  const by = r.leads?.byChannel;
  if (!r.leads || !by || !(channel in by)) return { kind: "none", text: NOT_COUNTED };
  return { kind: "number", value: by[channel]! };
}

/** Two amounts in one currency as decimal strings, added exactly (no floating point), keeping the longer decimals. */
function addAmount(a: string, b: string): string {
  const dec = (v: string) => (v.split(".")[1] ?? "").length;
  const d = Math.max(dec(a), dec(b));
  // whole minor units as integers (a sales total is far below 2^53), so 0.1 + 0.2 is 0.30, not 0.30000000000000004
  const minor = (v: string): number => {
    const [i = "0", f = ""] = v.split(".");
    return Number(i + f.padEnd(d, "0"));
  };
  const n = minor(a) + minor(b);
  const neg = n < 0;
  const abs = String(Math.abs(n)).padStart(d + 1, "0");
  const out = d === 0 ? abs : `${abs.slice(0, -d)}.${abs.slice(-d)}`;
  return neg ? `-${out}` : out;
}

/** The credit of one channel, from the api's map re-keyed by the Content channel key so an alias ("twitter") is the channel it means ("x"); aliases of one channel are added. */
export function salesFor(by: Record<string, SalesCredit>, channel: string): SalesCredit | undefined {
  let found: SalesCredit | undefined;
  for (const [raw, credit] of Object.entries(by)) {
    if ((contentChannelKey(raw) ?? raw) !== channel) continue;
    if (!found) {
      found = { orders: credit.orders, money: credit.money.map((m) => ({ ...m })) };
      continue;
    }
    found.orders += credit.orders;
    for (const m of credit.money) {
      const same = found.money.find((x) => x.currency === m.currency);
      if (same) same.amount = addAmount(same.amount, m.amount);
      else found.money.push({ ...m });
    }
  }
  return found;
}

/**
 * One channel's Sales cell: the orders credited to that channel's posts. A channel with none is a real 0 once any order has ever been credited to a post; before that the page
 * says "None yet" (the Sales tile says why), not a 0 it could not know.
 */
export function salesCell(r: Pick<ContentResults, "sales" | "salesByChannel"> | undefined, failed: boolean, channel: string): ChannelCell {
  if (failed) return { kind: "error" };
  if (!r) return { kind: "loading" };
  const mine = salesFor(r.salesByChannel, channel);
  if (mine) return { kind: "money", sales: mine };
  return r.sales ? { kind: "number", value: 0 } : { kind: "none", text: "None yet" };
}
