/**
 * Typed adapter for Commerce > Orders (cash on delivery): `/v1/commerce/cod-orders/*`, peakhour-api src/v1/routes/commerce/orders.ts. Those routes are the Shopify app's
 * own Orders handlers, so the types here are the subset of `helpers/orders-page.ts` this page draws. Pure: path builders, types and the sentences a screen shows.
 *
 * ★A figure the api could not read is `null`. This file never turns that into 0: the tile says it could not be read.
 */

const BASE = "/v1/commerce/cod-orders";

export const codOrdersPaths = {
  page: (windowDays: 7 | 28) => `${BASE}/page?window=${windowDays}`,
  table: (filter: CodOrdersFilter) => `${BASE}/table?filter=${encodeURIComponent(filter)}&limit=20`,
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
}

export interface CodOrdersTable {
  connected: boolean;
  filter: CodOrdersFilter;
  rows: CodOrderRow[];
  nextCursor: string | null;
}

export interface CodOrdersPage {
  connected: boolean;
  whatsapp: { state: WhatsAppState } | null;
  table: { filters: CodOrdersFilter[] } | null;
  report: {
    days: number;
    received: number;
    confirmed: number;
    cancelled: { total: number; afterDecline: number };
    prepaid: { orders: number } | null;
  } | null;
  failed: Record<string, { reason: string }>;
}

export interface CodWritesStatus {
  state: "off" | "on" | "needs_permission" | "stopped";
  message: string | null;
  rtoCostPerParcel: number | null;
  currency: string | null;
  askToConfirm: boolean;
}

export interface CodWriteAnswer {
  ok: boolean;
  message: string;
  row: CodOrderRow | null;
  link?: { url: string; kind: string; expiresAt: string; discountPct: number | null; amountDueFormatted: string | null };
}

/** The chip a list reads: On hold is the declined chip; Recent orders is every order where WhatsApp asks, else the cash-on-delivery ones. */
export function holdFilter(filters: readonly CodOrdersFilter[]): CodOrdersFilter | null {
  return filters.includes("declined") ? "declined" : null;
}
export function recentFilter(filters: readonly CodOrdersFilter[]): CodOrdersFilter | null {
  return filters.includes("all") ? "all" : filters.includes("cod") ? "cod" : null;
}

/** The order's status in the words the Shopify app uses. */
export function statusWords(s: RowStatus): string {
  switch (s.kind) {
    case "waiting": return s.worthChecking ? "Waiting, worth checking" : "Waiting for you";
    case "shipped": return "Shipped";
    case "asked": return "Asked, no answer yet";
    case "confirmed": return s.how === "paid_online" ? "Paid online" : "Confirmed";
    case "on_hold": return "On hold";
    case "declined": return "Declined";
    case "cancelled": return "Cancelled";
    case "released": return "Hold released";
    case "couldnt_ask": return "Couldn't ask";
    case "not_asked": return "Not asked";
  }
}

/** Money with 2 decimals in the order's own currency; an unknown amount is a dash, never 0. */
export function orderMoney(total: { amount: string; currency: string } | null): string {
  if (!total) return "-";
  const n = Number(total.amount);
  if (!Number.isFinite(n)) return "-";
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency: total.currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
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
