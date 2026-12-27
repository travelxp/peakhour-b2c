import type { ConsoleWindow } from "@/components/console/window";
import type { TileDelta } from "@/components/console/tile";
import { periodDelta, deltaText } from "@/lib/period-delta";
import { formatDayRange } from "@/lib/home-v2";
import { mayAct } from "@/lib/autonomy";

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
  /** `tz`: the business's zone, so the api cuts the same days as the screen. */
  cartsDetail: (w: Pick<ConsoleWindow, "from" | "to">, tz: string) => `${COMMERCE}/carts/detail?from=${w.from}&to=${w.to}&tz=${encodeURIComponent(tz)}`,
  assistantOutcomes: (days: 7 | 28 | 30) => `${COMMERCE}/assistant/outcomes?window=${days}`,
  assistantWhere: `${COMMERCE}/assistant/where`,
  /** The same `window` the outcomes tile reads, so the tab and the tile are one number. */
  assistantLeftToConfirm: (days: 7 | 28 | 30, offset = 0) => `${COMMERCE}/assistant/left-to-confirm?window=${days}${offset > 0 ? `&offset=${offset}` : ""}`,
  assistantChatSetAside: `${COMMERCE}/assistant/left-to-confirm/set-aside`,
  assistantChatAnswer: `${COMMERCE}/assistant/left-to-confirm/answer`,
  assistantStoreChat: `${COMMERCE}/assistant/store-chat`,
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
  stockNotNow: `${COMMERCE}/stock/not-now`,
  stockNotNowUndo: `${COMMERCE}/stock/not-now/undo`,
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
  /** Paid orders only. */
  gmvMinor: number;
  /** Paid orders. */
  orderCount: number;
  /** Placed orders: not cancelled, not a test order, paid or not. Absent on an older api. */
  placedCount?: number;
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
  /** Why `byOwner` is null while the orders were read (the paid-campaign read failed). Absent on an older api. */
  byOwnerReason?: string | null;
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
  /** The share of the kept reminders that were opened (0 to 1), or null with no kept record. */
  readRate: number | null;
  cartsBack: number;
  salesByCurrency: Array<{ currency: string; minor: number }>;
}
export interface CartTiles {
  watched: number;
  reminded: number;
  recovered: number;
  recoveredByCurrency: Array<{ currency: string; minor: number }>;
}
export interface CartInsight {
  key: "kind" | "evening" | "second";
  text: string;
}
export interface CartsDetail {
  window: WindowView;
  weeks: CartWeek[];
  /** The weeks of the window before. */
  priorWeeks: CartWeek[];
  /** Every Monday the window touches, and the Monday of the same week of the window before (the page lines the two up by position). */
  weekStarts: string[];
  priorWeekStarts: string[];
  /** For each of `weekStarts` (same position), the Monday of the week of the window before it is drawn against. */
  priorOfWeek: string[];
  byReminder: ReminderRow[];
  tiles: { current: CartTiles; prior: CartTiles };
  /** An estimate of Meta's message fees for the reminders sent, in the store's currency; null with no rate. */
  fees: { currency: string; totalMinor: number; perMessageMinor: number; messages: number; ratesAsOf: string } | null;
  insights: CartInsight[];
  /** The store's time zone the days and weeks were cut in; null = UTC days. */
  timeZone: string | null;
  /** Cart records are kept 60 days: whether each window lies wholly inside them, and the first day that does. */
  coverage: { keptDays: number; keptSince: string; current: boolean; prior: boolean };
  /** The api's read stopped at its row cap: the figures are floors, not totals. */
  partial: boolean;
}

/** One figure of the assistant's outcomes: the api's `AreaFigure`, the parts a tile reads. */
export interface OutcomeFigure {
  value: number | null;
  previous: number | null;
  comparable: number | null;
  reason?: string;
}
/** One chat the assistant promised to check (`GET /commerce/assistant/left-to-confirm`): the tile's own list. WhatsApp chats are in it as well as the website's. */
export interface LeftToConfirmItem {
  threadId: string;
  askedAt: string;
  question: string | null;
  /** The knowledge request this chat raised; null when it raised none. */
  requestId: string | null;
  state: "open" | "answered" | "set_aside";
  /** How many OTHER chats of the window raised the same request. "Not now" sets only this chat aside; the request closes when every one of them is. */
  alsoAsked?: number;
}

/** An open knowledge request no chat of the window is linked to (any channel, any age): "Still open from earlier". */
export interface StillOpenRequest {
  requestId: string;
  question: string;
  timesAsked: number;
  lastAskedAt: string | null;
}

export interface LeftToConfirm {
  window: { days: number; start: string; end: string };
  /** Every chat in the window: the "Left to confirm" tile's count. */
  total: number;
  /** Of ALL the chats of the window (not only the page), those still to answer. */
  toAnswer: number;
  /** Open first, then answered and set aside; `page` says which part of the list this is. */
  items: LeftToConfirmItem[];
  page?: { offset: number; limit: number; hasMore: boolean };
  /** Open requests no chat of the window is linked to. */
  stillOpen?: { total: number; items: StillOpenRequest[] };
  /** What the tab says is open (and the Insights row counts): `toAnswer` plus `stillOpen.total`. */
  openTotal?: number;
}

export interface AssistantOutcomes {
  answered: OutcomeFigure;
  handedToTeam: OutcomeFigure & { whatsapp?: OutcomeFigure };
  leftToConfirm: OutcomeFigure;
  window: { days: 7 | 28 | 30 };
}

export interface PromoDraft {
  id: string;
  name: string;
  templateName: string;
  language: string;
  bodyParams: string[];
  audience: { kind: string; days?: number; sourceProductId?: string; collectionId?: string };
  scheduledFor: string | null;
  /** What suggested the draft, and the offer it is about: kept so a reopened draft still sends tagged and checked. */
  promo?: { suggestionId?: string; kind: string; angle: string } | null;
  offerCampaignId?: string | null;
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

/** Window words for a source line: "last 30 days" or "12 Nov – 9 Dec" (the window's own day labels, which are the business's days, printed as dates and never as raw ISO). */
export function windowWords(w: Pick<ConsoleWindow, "window" | "days" | "from" | "to">): string {
  return w.window === "custom" ? (formatDayRange(w.from, w.to) ?? `${w.from} to ${w.to}`) : `last ${w.days} days`;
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

/** The assistant's api window: it reads 7 or 30 days only. Any other console window reads 30, and the page says so. */
export function assistantWindow(w: Pick<ConsoleWindow, "window">): { days: 7 | 30; follows: boolean } {
  if (w.window === "7d") return { days: 7, follows: true };
  return { days: 30, follows: w.window === "30d" };
}

/** An outcome figure's delta against the 30 or 7 days before, from the api's own `comparable` rule. */
export function outcomeDelta(f: OutcomeFigure, vs: string, opts: { lowerIsBetter?: boolean } = {}): TileDelta | undefined {
  return tileDeltaOf(f.comparable, f.previous, vs, opts);
}

/** Week label for the chart: "9 Dec". */
export function weekLabel(weekStart: string): string {
  const [y, m, d] = weekStart.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!)).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

export interface CartWeekPoint {
  /** The Monday the week starts on. */
  date: string;
  value: number;
  /** The same week of the window before, or undefined when compare is off or the window before is not wholly in the kept records. */
  prior?: number;
}

/**
 * The chart's points: EVERY week of the window (a week with nothing back is a zero, not a gap that joins its neighbours), in the one currency drawn, each with the same week of the window before when
 * `withPrior`. Pure.
 */
export function cartWeekPoints(d: Pick<CartsDetail, "weeks" | "priorWeeks" | "weekStarts" | "priorOfWeek">, currency: string, withPrior: boolean): CartWeekPoint[] {
  const cur = new Map(d.weeks.filter((w) => w.currency === currency).map((w) => [w.weekStart, w.minor]));
  const prior = new Map(d.priorWeeks.filter((w) => w.currency === currency).map((w) => [w.weekStart, w.minor]));
  return d.weekStarts.map((date, i) => ({ date, value: cur.get(date) ?? 0, ...(withPrior ? { prior: prior.get(d.priorOfWeek[i] ?? "") ?? 0 } : {}) }));
}

/** A cart read with every field the page needs, whatever an older api left out. `tiles` stays null when the api sent none (the page then says the figures are not available, not zeros). */
export type CartsRead = Omit<CartsDetail, "tiles"> & { tiles: CartsDetail["tiles"] | null };
export function cartsReadOf(d: Partial<CartsDetail>): CartsRead {
  return {
    window: d.window as CartsDetail["window"],
    weeks: d.weeks ?? [],
    priorWeeks: d.priorWeeks ?? [],
    // an older api sends no list of weeks: the weeks that have sales stand in for it, oldest first
    weekStarts: d.weekStarts && d.weekStarts.length > 0 ? d.weekStarts : [...new Set((d.weeks ?? []).map((w) => w.weekStart))].sort(),
    priorWeekStarts: d.priorWeekStarts ?? [],
    priorOfWeek: d.priorOfWeek ?? [],
    byReminder: d.byReminder ?? [],
    tiles: d.tiles ?? null,
    fees: d.fees ?? null,
    insights: d.insights ?? [],
    timeZone: d.timeZone ?? null,
    coverage: d.coverage ?? { keptDays: 60, keptSince: "", current: true, prior: false },
    partial: d.partial === true,
  };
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

/** The code of an api refusal, or null. */
export function refusalCode(err: unknown): string | null {
  const c = (err as { code?: unknown } | null)?.code;
  return typeof c === "string" ? c : null;
}

/**
 * The owner's monthly Peaks budget for an agent is used up (api 402 `AGENT_BUDGET_REACHED`): the api's own sentence, or null when the error is anything else. The page shows the sentence and a link to
 * Settings > Autonomy, never a Retry (asking again cannot help until the budget is raised or the month turns).
 */
export function agentBudgetSentence(err: unknown): string | null {
  if (refusalCode(err) !== "AGENT_BUDGET_REACHED") return null;
  return refusalSentence(err, "This agent has used its Peaks budget for the month. Nothing was charged.");
}

/**
 * The state of a review's Publish button. `mayPublish`: the api needs an editor (an unknown role is not blocked, the api still refuses with a sentence). `cannotPost`: the store has no way to post a reply under this review
 * (api 409 `REPLY_CHANNEL_UNSUPPORTED`), so "Copy the reply" and "I posted it myself" are promoted and Publish goes.
 */
export function publishStance(role: string | null | undefined, publishError: unknown): { mayPublish: boolean; cannotPost: boolean } {
  return { mayPublish: mayAct(role, "editor"), cannotPost: refusalCode(publishError) === "REPLY_CHANNEL_UNSUPPORTED" };
}

/** What a refused publish says the reply promises (api 409 `REPLY_PROMISES_UNCONFIRMED`, details.promises), or [] for any other error. */
export function promisesOfRefusal(err: unknown): string[] {
  if (refusalCode(err) !== "REPLY_PROMISES_UNCONFIRMED") return [];
  const p = (err as { details?: { promises?: unknown } } | null)?.details?.promises;
  return Array.isArray(p) ? p.filter((x): x is string => typeof x === "string") : [];
}

/** "a refund", "a refund and a replacement", "a refund, a replacement and a discount or code". */
export function promiseList(promises: string[]): string {
  if (promises.length <= 1) return promises[0] ?? "";
  return `${promises.slice(0, -1).join(", ")} and ${promises[promises.length - 1]}`;
}

const SOURCE_NAMES: Record<string, string> = { woocommerce: "WooCommerce", shopify: "Shopify", judgeme: "Judge.me", google_business: "Google" };

/** A review row's source in words: the app or store it was read from. An unknown source is shown as it came, capitalised, never hidden. */
export function reviewSourceName(source: string): string {
  const known = SOURCE_NAMES[source.toLowerCase()];
  if (known) return known;
  const spaced = source.replace(/[_-]+/g, " ").trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/** Where the reviews on the page came from: "WooCommerce", "Judge.me and WooCommerce", or null when no review names one. */
export function reviewSourcesLine(sources: Array<string | null | undefined>): string | null {
  const names = [...new Set(sources.filter((x): x is string => !!x && x.trim() !== "").map(reviewSourceName))].sort();
  if (names.length === 0) return null;
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/**
 * The source names for the two things the banner can say: where Publish reply posts, and where the merchant posts the reply themselves. A source counts as posting only when EVERY loaded review of it can be
 * published, so the sentence is never claimed for a store that cannot.
 */
export function reviewSourceGroups(items: Array<{ source?: string | null; canPublish?: boolean }>): { posts: string | null; manual: string | null } {
  const manual = new Set(items.filter((r) => r.canPublish !== true).map((r) => r.source));
  return {
    posts: reviewSourcesLine(items.map((r) => r.source).filter((s) => !manual.has(s))),
    manual: reviewSourcesLine([...manual]),
  };
}

/** The reason a typed refusal carries, for a toast or a line: the api's own sentence. */
export function refusalSentence(err: unknown, fallback: string): string {
  const m = (err as { message?: unknown } | null)?.message;
  return typeof m === "string" && m.trim() ? m : fallback;
}
