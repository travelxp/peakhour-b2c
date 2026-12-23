import { fmtNum } from "@/lib/number-format";
import { formatInBusinessZone } from "@/lib/zoned-format";
/**
 * Typed adapter for Commerce > Orders (cash on delivery): `/v1/commerce/cod-orders/*`, peakhour-api src/v1/routes/commerce/orders.ts. Those routes are the Shopify app's
 * own Orders handlers, so the types here are the subset of `helpers/orders-page.ts` this page draws. Pure: path builders, types and the sentences a screen shows.
 *
 * ★A figure the api could not read is `null`. This file never turns that into 0: the tile says it could not be read.
 */

const BASE = "/v1/commerce/cod-orders";

export const codOrdersPaths = {
  /** The report's window: a number of days (the picker's presets), or a custom range of dates (YYYY-MM-DD, both days included; the api reads it in the business's time zone, up to 365 days). */
  page: (win: number | { from: string; to: string }) => `${BASE}/page?${typeof win === "number" ? `days=${win}` : `from=${encodeURIComponent(win.from)}&to=${encodeURIComponent(win.to)}`}`,
  table: (filter: CodOrdersFilter, cursor?: string | null) => `${BASE}/table?filter=${encodeURIComponent(filter)}&limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
  onHold: `${BASE}/on-hold`,
  /** One order of this store by id, whatever list it would be on (the Inbox's "Open order" link). 404 = gone or not this store's. */
  order: (id: string) => `${BASE}/order/${encodeURIComponent(id)}`,
  writes: `${BASE}/writes`,
  releaseHold: (id: string) => `${BASE}/${encodeURIComponent(id)}/release-hold`,
  cancel: (id: string) => `${BASE}/${encodeURIComponent(id)}/cancel`,
  payOnlineLink: (id: string) => `${BASE}/${encodeURIComponent(id)}/pay-online-link`,
} as const;

export type CodOrdersFilter = "waiting" | "declined" | "asked" | "couldnt" | "confirmed" | "not_asked" | "cod" | "all" | "attention";
export type WhatsAppState = "live" | "stopped" | "not_connected";

export type RowStatus =
  | { kind: "waiting"; worthChecking: { why: string } | null }
  | { kind: "shipped" }
  | { kind: "asked" }
  | { kind: "confirmed"; how: "whatsapp" | "paid_online" }
  | { kind: "on_hold" }
  | { kind: "declined" }
  | { kind: "cancelled" }
  | { kind: "released" }
  | { kind: "couldnt_ask"; why: string }
  | { kind: "not_asked" };

export interface CodOrderRow {
  id: string;
  label: string;
  adminUrl: string | null;
  total: { amount: string; currency: string } | null;
  placedAt: string | null;
  status: RowStatus;
  actions: { releaseHold: boolean; cancel: boolean; sendPayOnlineLink: boolean };
  payOnlineQuote: { pct: number; amountDue: string; currency: string } | null;
  payOnlineQuoteWhy: string | null;
  holdNote: { state: "held" | "released" | "not_held"; why: string } | null;
  customerName: string | null;
  /** What was ordered: the first product's title, then "+N more"; null or absent when the order has no line items. */
  items?: string | null;
  /** ORDERS3 (additive, On hold list only): why the order is held, in the api's words. */
  holdWhy?: string;
  /** The shopper's chat with this business (the Inbox thread id); null or absent when there is none. */
  conversationId?: string | null;
  /** A request the shopper made on this order (an address change, a cancel, a refund) that waits for the team. */
  request?: { title: string } | null;
}

export interface CodOrdersTable {
  connected: boolean;
  filter: CodOrdersFilter;
  rows: CodOrderRow[];
  nextCursor: string | null;
}

/** The orders Peakhour is holding now: the same read as the app's Do next count. */
export interface CodOnHold {
  connected: boolean;
  rows: CodOrderRow[];
  /** True when more orders were held than the read carries. */
  atLeast: boolean;
}

export interface CodOrdersPage {
  connected: boolean;
  whatsapp: { state: WhatsAppState } | null;
  table: { filters: CodOrdersFilter[] } | null;
  report: {
    days: number;
    received: number;
    /** Every order of the window, cash on delivery or not; null when it could not be read. Absent on an older api. */
    allOrders?: number | null;
    confirmed: number;
    cancelled: { total: number; afterDecline: number };
    prepaid: { orders: number; collected?: { amount: number | null; currency: string | null; atLeast: boolean } } | null;
  } | null;
  failed: Record<string, { reason: string }>;
}

export interface CodWritesStatus {
  state: "off" | "on" | "needs_permission" | "stopped";
  message: string | null;
  rtoCostPerParcel: number | null;
  currency: string | null;
  askToConfirm: boolean;
  /** "Hold risky orders until confirmed" (absent on an older api: on). */
  holdRisky?: boolean;
  /** "Offer to pay online instead" and the percentage it gives. */
  offerPayOnline?: boolean;
  payOnlinePct?: number | null;
}

export interface CodWriteAnswer {
  ok: boolean;
  message: string;
  row: CodOrderRow | null;
  link?: { url: string; kind: string; expiresAt: string; discountPct: number | null; amountDueFormatted: string | null };
}

/** The chip Recent orders reads: every order where WhatsApp asks, else the cash-on-delivery ones. (On hold is its own read, `onHold`.) */
export function recentFilter(filters: readonly CodOrdersFilter[]): CodOrdersFilter | null {
  return filters.includes("all") ? "all" : filters.includes("cod") ? "cod" : null;
}

/** The order's status in the words the Shopify app uses. */
export function statusWords(s: RowStatus): string {
  switch (s.kind) {
    case "waiting": return s.worthChecking ? "Waiting for a reply, worth checking" : "Waiting for a reply";
    case "shipped": return "Shipped";
    case "asked": return "Asked, no answer yet";
    case "confirmed": return s.how === "paid_online" ? "Paid online instead" : "Confirmed";
    case "on_hold": return "On hold";
    case "declined": return "Declined";
    case "cancelled": return "Cancelled";
    case "released": return "Hold released";
    case "couldnt_ask": return "Couldn't ask";
    case "not_asked": return "Not asked";
  }
}

/** The tone of a status word: waiting is quiet, confirmed is good, paid online is information, a cancel or a decline is a problem. */
export function statusTone(s: RowStatus): "med" | "ok" | "info" | "crit" | "high" {
  switch (s.kind) {
    case "confirmed": return s.how === "paid_online" ? "info" : "ok";
    case "cancelled": case "declined": return "crit";
    case "on_hold": case "couldnt_ask": return "high";
    default: return "med";
  }
}

/** When an order was placed, short: "today 11:02", "yesterday", else the date. An unknown time is a dash. `now` is injectable for tests. */
export function placedWords(iso: string | null, now: Date = new Date()): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  // ★THE BUSINESS'S DAYS AND CLOCK (never the browser's): with no zone known the time is a dash
  const key = (x: Date) => formatInBusinessZone(x, "en-CA", { year: "numeric", month: "2-digit", day: "2-digit" });
  if (!key(d)) return "-";
  const gap = Math.round((Date.parse(`${key(now)}T00:00:00Z`) - Date.parse(`${key(d)}T00:00:00Z`)) / 86_400_000);
  if (gap === 0) return `today ${formatInBusinessZone(d, [], { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}`;
  if (gap === 1) return "yesterday";
  return formatInBusinessZone(d, [], { day: "numeric", month: "short" });
}

/** A whole-number percentage of `part` in `whole`, or null when `whole` is 0 or unknown: never a made-up 0%. */
export function percentOf(part: number, whole: number | null | undefined): number | null {
  return whole && whole > 0 ? Math.round((part / whole) * 100) : null;
}

/** Money with 2 decimals in the order's own currency; an unknown amount is a dash, never 0. */
export function orderMoney(total: { amount: string; currency: string } | null): string {
  if (!total) return "-";
  const n = Number(total.amount);
  if (!Number.isFinite(n)) return "-";
  try {
    return fmtNum(n, { style: "currency", currency: total.currency, minimumFractionDigits: 2, maximumFractionDigits: 2 });
  } catch {
    return `${n.toFixed(2)} ${total.currency}`;
  }
}

/** The return cost typed into the settings form: blank clears it; anything else must be a number from 0 up. */
export function parseReturnCost(text: string): { ok: true; value: number | null } | { ok: false; error: string } {
  const t = text.trim();
  if (t === "") return { ok: true, value: null };
  const n = Number(t);
  if (!Number.isFinite(n) || n < 0) return { ok: false, error: "Enter the cost as a number, 0 or more." };
  return { ok: true, value: Math.round(n * 100) / 100 };
}

/** What an api refusal means for the whole page, or null when it is an ordinary failure (shown with Try again). */
export function pageRefusal(error: unknown): { title: string; text: string; connect?: boolean } | null {
  const code = (error as { code?: string } | null)?.code;
  if (code === "WHATSAPP_UNAVAILABLE") return { title: "Not available in your country yet", text: "Peakhour's WhatsApp confirmations for cash-on-delivery orders aren't offered where your store is." };
  if (code === "NOT_SHOPIFY_STORE") return { title: "Orders work with Shopify stores", text: "Connect a Shopify store to see and manage cash-on-delivery orders here.", connect: true };
  return null;
}
