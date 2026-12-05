import type { ConsoleWindow } from "@/components/console/window";
import type { TileDelta } from "@/components/console/tile";
import { periodDelta, deltaText } from "@/lib/period-delta";

/**
 * Typed adapter for the Commerce Console's phase-3 reads and writes (`/v1/commerce/...`, peakhour-api lane a9). Pure: path builders, response types and the
 * helpers that turn a response into what a tile or a table shows. The hooks that call them are `@/hooks/use-commerce-console`.
 *
 * A figure that the api could not read is `null` with a reason; every helper keeps that apart from zero (rule E2).
 */

const COMMERCE = "/v1/commerce";

export const consolePaths = {
  salesWindow: (w: Pick<ConsoleWindow, "from" | "to">) => `${COMMERCE}/summary/window?from=${w.from}&to=${w.to}`,
  reviewsWindow: (w: Pick<ConsoleWindow, "from" | "to">) => `${COMMERCE}/reviews/window?from=${w.from}&to=${w.to}`,
  cartsDetail: (w: Pick<ConsoleWindow, "from" | "to">) => `${COMMERCE}/carts/detail?from=${w.from}&to=${w.to}`,
  assistantOutcomes: (days: 7 | 28) => `${COMMERCE}/assistant/outcomes?window=${days}`,
  resync: `${COMMERCE}/products/resync`,
  syncStatus: `${COMMERCE}/products/sync`,
  listingQuote: `${COMMERCE}/listing-fix/quote`,
  listingDrafts: `${COMMERCE}/listing-fix/drafts`,
  listingApply: `${COMMERCE}/listing-fix/apply`,
  listingUndo: `${COMMERCE}/listing-fix/undo`,
  vendorTerms: `${COMMERCE}/vendor-terms`,
  stopTest: (id: string) => `${COMMERCE}/pricer/tests/${encodeURIComponent(id)}/stop`,
  skipped: `${COMMERCE}/pricer/skipped`,
  skip: `${COMMERCE}/pricer/skip`,
  unskip: `${COMMERCE}/pricer/unskip`,
  reviewPublish: (id: string) => `${COMMERCE}/reviews/${encodeURIComponent(id)}/publish`,
  reviewDone: (id: string) => `${COMMERCE}/reviews/${encodeURIComponent(id)}/done`,
  drafts: `${COMMERCE}/wa-marketing/drafts`,
  draft: (id: string) => `${COMMERCE}/wa-marketing/drafts/${encodeURIComponent(id)}`,
  promoTest: `${COMMERCE}/wa-marketing/test`,
  promoRewrite: `${COMMERCE}/wa-marketing/rewrite`,
} as const;

// -- types ---------------------------------------------------------------------------------

export interface WindowView {
  from: string;
  to: string;
  days: number;
  prevFrom: string;
  prevTo: string;
}

export interface SalesFigures {
  gmvMinor: number;
  orderCount: number;
  aovMinor: number;
}

export type OwnerPart = { gmvMinor: number; orderCount: number } | { gmvMinor: null; orderCount: null; reason: string };

export interface SalesWindow {
  window: WindowView;
  currency: string | null;
  ordersRead: boolean;
  current: SalesFigures | null;
  prior: SalesFigures | null;
  byOwner: { store: OwnerPart; growth: OwnerPart; content: OwnerPart } | null;
}

export interface ReviewFigures {
  count: number;
  averageRating: number | null;
  replied: number;
  analysed: number;
  positive: number;
}
export interface ReviewsWindow {
  window: WindowView;
  current: ReviewFigures;
  prior: ReviewFigures;
}

export interface CartWeek {
  weekStart: string;
  currency: string;
  carts: number;
  minor: number;
}
export interface ReminderRow {
  step: 1 | 2;
  sent: number;
  read: number | null;
  cartsBack: number;
  salesByCurrency: Array<{ currency: string; minor: number }>;
}
export interface CartsDetail {
  window: WindowView;
  weeks: CartWeek[];
  byReminder: ReminderRow[];
}

/** One figure of the assistant's outcomes: the api's `AreaFigure`, the parts a tile reads. */
export interface OutcomeFigure {
  value: number | null;
  previous: number | null;
  comparable: number | null;
  reason?: string;
}
export interface AssistantOutcomes {
  answered: OutcomeFigure;
  handedToTeam: OutcomeFigure & { whatsapp?: OutcomeFigure };
  leftToConfirm: OutcomeFigure;
  window: { days: 7 | 28 };
}

export interface PromoDraft {
  id: string;
  name: string;
  templateName: string;
  language: string;
  bodyParams: string[];
  audience: { kind: string; days?: number; sourceProductId?: string };
  scheduledFor: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface VendorTerm {
  vendor: string;
  leadTimeDays: number;
  coverDays: number;
  isDefault: boolean;
}

// -- helpers -------------------------------------------------------------------------------

/** Window words for a source line: "last 28 days" or "12 Nov to 9 Dec". */
export function windowWords(w: Pick<ConsoleWindow, "window" | "days" | "from" | "to">): string {
  return w.window === "custom" ? `${w.from} to ${w.to}` : `last ${w.days} days`;
}

/**
 * A tile delta for a change between two windows. Null when compare is off (no `vs`), when there is no prior value, or when the prior window was
 * not read. A rise is good unless `lowerIsBetter`.
 */
export function tileDeltaOf(now: number | null | undefined, prev: number | null | undefined, vs: string, opts: { lowerIsBetter?: boolean } = {}): TileDelta | undefined {
  if (!vs || now == null || prev == null) return undefined;
  const d = periodDelta(now, prev, opts);
  if (!d) return undefined;
  if (d.direction === "flat") return { value: "no change", tone: "flat", vs };
  const text = deltaText(d).replace(/^[+-]/, "") + (d.basis === "percent" ? "%" : "");
  return { value: text, tone: d.tone === "good" ? "good" : d.tone === "bad" ? "bad" : "flat", vs };
}

/** The share of `part` in `whole` as a whole percent, null when there is no whole. */
export function sharePct(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 100) : null;
}

/** The assistant's api window: it reads 7 or 28 days only. Any other console window reads 28, and the page says so. */
export function assistantWindow(w: Pick<ConsoleWindow, "window">): { days: 7 | 28; follows: boolean } {
  if (w.window === "7d") return { days: 7, follows: true };
  return { days: 28, follows: w.window === "28d" };
}

/** An outcome figure's delta against the 28 or 7 days before, from the api's own `comparable` rule. */
export function outcomeDelta(f: OutcomeFigure, vs: string, opts: { lowerIsBetter?: boolean } = {}): TileDelta | undefined {
  return tileDeltaOf(f.comparable, f.previous, vs, opts);
}

/** Week label for the chart: "9 Dec". */
export function weekLabel(weekStart: string): string {
  const [y, m, d] = weekStart.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!)).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

/** The weeks of one currency (the chart draws one money unit; a second currency is listed in the note, never added in). */
export function weeksOfCurrency(weeks: CartWeek[]): { currency: string | null; rows: CartWeek[]; others: string[] } {
  const totals = new Map<string, number>();
  for (const w of weeks) totals.set(w.currency, (totals.get(w.currency) ?? 0) + w.minor);
  const ranked = [...totals].sort((a, b) => b[1] - a[1]).map(([c]) => c);
  const currency = ranked[0] ?? null;
  return { currency, rows: weeks.filter((w) => w.currency === currency), others: ranked.slice(1) };
}

/** Lead time for a product's vendor: the api's plan already carries it per candidate; this is the words. */
export function leadTimeWords(days: number, isDefault: boolean): string {
  return `${days} ${days === 1 ? "day" : "days"}${isDefault ? " (default)" : ""}`;
}

/** The reason a typed refusal carries, for a toast or a line: the api's own sentence. */
export function refusalSentence(err: unknown, fallback: string): string {
  const m = (err as { message?: unknown } | null)?.message;
  return typeof m === "string" && m.trim() ? m : fallback;
}
