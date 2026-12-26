/**
 * Typed adapter for Commerce > Orders, every order of every store: `/v1/commerce/orders/*`, peakhour-api src/v1/routes/commerce/orders-all.ts. Pure: paths, types and the words a screen shows.
 * ★A figure the api could not read is absent, never 0. ★Two currencies are never added: every total is per currency.
 */
import type { CodOrderRow } from "@/lib/api/commerce-cod-orders";
import { statusTone, statusWords } from "@/lib/api/commerce-cod-orders";
import { withStore, type CommerceStore } from "@/lib/commerce-store";
import { ORDERS_RANGE_MAX_DAYS, dayInZone } from "@/lib/orders-window";

const BASE = "/v1/commerce/orders";

export type OrdersTab = "all" | "prepaid" | "cod";
/** The chips the page offers. A channel with no order feed (Amazon) is drawn and never asked for. */
export const ORDER_CHANNELS = [
  { key: "all", label: "All channels" },
  { key: "shopify", label: "Shopify" },
  { key: "woocommerce", label: "WooCommerce" },
  { key: "amazon", label: "Amazon" },
] as const;
export type OrdersChannel = (typeof ORDER_CHANNELS)[number]["key"];
export const CHANNELS_WITHOUT_ORDERS: readonly OrdersChannel[] = ["amazon"];

/** The channels whose cash-on-delivery orders Peakhour can confirm, hold and cancel (the api's `codEngine` trait). */
const COD_TOOL_PLATFORMS: readonly string[] = ["shopify"];
export const channelHasCodTools = (channel: string): boolean => COD_TOOL_PLATFORMS.includes(channel);

interface StorePick {
  stores?: CommerceStore[];
  store: CommerceStore | null;
  merchantId: string | undefined;
  path: (p: string) => string;
}

/** The active store when it has the cash-on-delivery tools (or no store is known yet), else the business's first store that does, else the active one. */
export function codStoreOf<S extends StorePick>(active: S): S {
  if (!active.store || channelHasCodTools(active.store.platform)) return active;
  const other = active.stores?.find((s) => channelHasCodTools(s.platform));
  if (!other) return active;
  const merchantId = (active.stores?.length ?? 0) > 1 ? other.merchantId : undefined;
  return { ...active, store: other, merchantId, path: (p: string) => withStore(p, merchantId) };
}

export interface MoneyPart {
  orders: number;
  amountMinor: number;
  unknownOrders: number;
}

export interface OrderTotals {
  currency: string | null;
  orders: number;
  valueMinor: number;
  unknownOrders: number;
  prepaidOrders: number;
  codOrders: number;
  prepaid: MoneyPart;
  codCollected: MoneyPart;
  codToCollect: MoneyPart;
  prepaidPending: MoneyPart;
  /** No status recorded for these (a WooCommerce custom status): neither paid nor unpaid. */
  statusUnknown: MoneyPart;
  adjusted: MoneyPart;
  switched: MoneyPart;
}

export interface ChannelRef {
  channel: string;
  label: string;
}

/** A store whose figures are missing or incomplete for the window: read only `since` a later date, or last fully checked at `checkedAt`. */
export type StoreCoverage = ChannelRef & { name: string; since?: string | null; checkedAt?: string | null; reason?: "no_access" | "not_read"; newerArriveAsSent?: boolean };

export type OrdersSummary =
  | { available: false; channel: string }
  | {
      available: true;
      channel: string;
      connected: ChannelRef[];
      ordersRead: boolean;
      notRead: StoreCoverage[];
      partial?: StoreCoverage[];
      totals: OrderTotals[];
      byChannel: Array<ChannelRef & { totals: OrderTotals[] }>;
      /** Null when no store's orders were read: there is no number to show, never 0. */
      counts: Record<"orders" | "prepaid" | "cod" | "cancelled" | "test" | "testPrepaid" | "testCod", number | null> & { cancelledPrepaid?: number | null; cancelledCod?: number | null };
      window: { from: string; to: string; days: number };
    };

export type RowPayment = "test" | "paid" | "paid_online_was_cod" | "collected" | "to_collect" | "not_collected" | "pending" | "status_unknown" | "not_paid" | "part_paid" | "part_refunded" | "refunded" | "voided";
export type RowState = "cancelled" | "test" | "delivered" | "shipped" | "part_shipped" | "returned" | "to_ship" | "not_known";

export interface OrderListRow extends ChannelRef {
  id: string;
  merchantId: string;
  number: string;
  items: string | null;
  customerName: string | null;
  type: "prepaid" | "cod";
  payment: RowPayment;
  gateway: string | null;
  amount: { amount: string; currency: string } | null;
  placedAt: string | null;
  status: RowState;
  adminUrl: string | null;
  cod: CodOrderRow | null;
}

export type OrdersList =
  | { available: false; channel: string }
  | { available: true; channel: string; rows: OrderListRow[]; nextCursor: string | null; notRead: StoreCoverage[]; partial?: StoreCoverage[]; codUnavailable: boolean };

/** The one order a link names, from its own store. */
export interface LinkedOrderRead {
  row: OrderListRow;
  codUnavailable: boolean;
}

const query = (q: Record<string, string | null | undefined>) =>
  Object.entries(q)
    .filter((e): e is [string, string] => !!e[1])
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join("&");

/** True when some store's orders are missing from the window, in whole or in part: a total is then not the whole, and nothing is compared with it. */
export const incompleteRead = (s: { notRead: StoreCoverage[]; partial?: StoreCoverage[] }): boolean => s.notRead.length > 0 || (s.partial?.length ?? 0) > 0;

/** One sentence for each store that is not read in full, naming the date. `day` writes a date in the business's zone ("" when it cannot). */
export function coverageLines(s: { notRead: StoreCoverage[]; partial?: StoreCoverage[] }, day: (iso: string) => string): string[] {
  const who = (c: StoreCoverage) => `${c.name} (${c.label})`;
  const on = (iso: string | null | undefined) => (iso ? day(iso) : "");
  return [
    ...s.notRead.map((c) => (c.reason === "no_access" ? `${who(c)} hasn't given Peakhour access to its orders, so they aren't in these totals.` : on(c.since) ? `${who(c)} has been read only from ${on(c.since)}, so none of it is in this period's figures.` : `Orders from ${who(c)} haven't been read yet, so they aren't in these totals.`)),
    ...(s.partial ?? []).flatMap((c) => [
      ...(c.since ? [`Orders from ${who(c)} have been read only from ${on(c.since) || "a later date"}, so these figures miss anything before then.`] : []),
      ...(c.checkedAt ? [c.newerArriveAsSent ? `${c.label} orders from ${c.name} were last fully checked on ${on(c.checkedAt) || "an earlier day"}. Newer ones are added as the store sends them.` : `${who(c)} was last fully checked on ${on(c.checkedAt) || "an earlier day"}, so newer changes may be missing.`] : []),
    ]),
  ];
}

/**
 * The window the reads take. `to` is first held to today in the business zone (a link with a later date), THEN a longer range (an old link) is moved up to the longest: never sent to be refused.
 * A window that was changed has no previous window to compare with.
 */
export function clampOrdersWindow<W extends { from: string; to: string; days: number; prevFrom?: string | null; prevTo?: string | null }>(w: W, zone: string | null, now: Date = new Date()): W {
  const DAY = 86_400_000;
  const at = (d: string) => Date.parse(`${d}T00:00:00Z`);
  const today = dayInZone(now, zone);
  const to = w.to > today ? today : w.to;
  const floor = new Date(at(to) - (ORDERS_RANGE_MAX_DAYS - 1) * DAY).toISOString().slice(0, 10);
  const from = w.from > to ? to : w.from < floor ? floor : w.from;
  if (to === w.to && from === w.from) return w;
  return { ...w, from, to, days: Math.round((at(to) - at(from)) / DAY) + 1, prevFrom: null, prevTo: null };
}

export const ordersPaths = {
  one: (id: string) => `${BASE}/one/${encodeURIComponent(id)}`,
  summary: (w: { from: string; to: string }, channel: OrdersChannel) => `${BASE}/summary?${query({ from: w.from, to: w.to, channel })}`,
  list: (w: { from: string; to: string }, f: { channel: OrdersChannel; tab: OrdersTab; includeTest: boolean }, cursor?: string | null) =>
    `${BASE}/list?${query({ from: w.from, to: w.to, channel: f.channel, tab: f.tab, includeTest: f.includeTest ? "1" : null, cursor })}`,
} as const;

export const tabOf = (raw: string | null | undefined): OrdersTab => (raw === "prepaid" || raw === "cod" ? raw : "all");
export const channelOf = (raw: string | null | undefined): OrdersChannel => ORDER_CHANNELS.find((c) => c.key === raw)?.key ?? "all";

/** The second line of the Payment cell. A paid prepaid order names the store's gateway. */
export function paymentWords(r: Pick<OrderListRow, "payment" | "gateway">): string {
  switch (r.payment) {
    case "test": return "Test payment";
    case "paid": return r.gateway ? `Paid · ${r.gateway.replace(/_/g, " ")}` : "Paid";
    case "paid_online_was_cod": return "Paid online · was COD";
    case "collected": return "Collected";
    case "to_collect": return "to collect";
    case "not_collected": return "not collected";
    case "pending": return "Payment pending";
    case "status_unknown": return "Status not known";
    case "not_paid": return "not paid";
    case "part_paid": return "Part paid";
    case "part_refunded": return "Part refunded";
    case "refunded": return "Refunded";
    case "voided": return "Voided";
  }
}

/** The cash-on-delivery engine's statuses that say more than "To ship". */
const LANE_KINDS: readonly string[] = ["waiting", "asked", "confirmed", "on_hold", "declined", "released", "couldnt_ask"];

export type PillTone = "crit" | "high" | "med" | "ok" | "info";

/** The Status pill: not counted first, then where the parcel is, then what the cash-on-delivery confirmation says. */
export function rowStatus(r: Pick<OrderListRow, "status" | "cod">): { words: string; tone: PillTone } {
  switch (r.status) {
    case "cancelled": return { words: "Cancelled · not counted", tone: "crit" };
    case "test": return { words: "Test · not counted", tone: "info" };
    case "delivered": return { words: "Delivered", tone: "ok" };
    case "shipped": return { words: "Shipped", tone: "ok" };
    case "part_shipped": return { words: "Part shipped", tone: "med" };
    case "returned": return { words: "Returned", tone: "med" };
    // ★`not_known` (owner 2026-12-26): the shop's own custom status does not say whether the order shipped, so it is never called "To ship"
    case "to_ship":
    case "not_known": {
      const s = r.cod?.status;
      if (s && LANE_KINDS.includes(s.kind)) return { words: statusWords(s), tone: statusTone(s) };
      return r.status === "to_ship" ? { words: "To ship", tone: "med" } : { words: "Status not known", tone: "info" };
    }
  }
}
