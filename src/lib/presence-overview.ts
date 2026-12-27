/**
 * The Presence overview's words and arithmetic (lane PR-OVER). No React, so they are unit tested. The api (`GET /v1/presence/overview`) does the several-shops sums
 * (the same days for every shop, rating weighted by review count, score averaged); this file only says them.
 *
 * ★A MISSING FIGURE IS NEVER A ZERO: `current: null` is "no figure", and a tile says so in words. ★NO NETWORK IS NAMED: its name arrives as a label.
 */
import { deltaOf, type TileDelta } from "@/components/console/tile";
import { fmtNum } from "@/lib/number-format";

export type FigureKey = "calls" | "directions" | "websiteClicks" | "views";
export type NeedLevel = "urgent" | "high" | "ok";
export type OverviewPart = "figures" | "reviews" | "score" | "changes" | "reputation" | "did" | "outcome" | "foundBy" | "summary" | "words";

export interface ShopRef {
  locationName: string;
  title: string | null;
}

export interface FigureTotal {
  current: number | null;
  /** The window before, over the same shops as `change.current`. */
  prior: number | null;
  /** What the change compares: this figure over the shops that also have a prior figure, and the shops left out of it. */
  change?: { current: number | null; notCompared: ShopRef[] };
  /** The last day any shop has a figure for; null with none. Days after it are not counted. */
  through: string | null;
  days: { window: number; current: number; prior: number };
  byShop: Array<ShopRef & { value: number }>;
  left: ShopRef[];
  missingDays: Array<ShopRef & { missing: number }>;
  /** Only on `views`: Maps and Search over the same days and shops as `current`. Null (or absent on an older api) when the whole window does not have the split. */
  split?: { maps: number; search: number } | null;
}

export interface OverviewPlace extends ShopRef {
  rating: number | null;
  ratedCount: number;
  reviewsWaiting: number | null;
  listingScore: number | null;
  callsAndDirections: number | null;
  needs: Array<{ level: NeedLevel; text: string }>;
  need: { level: NeedLevel; text: string };
}

export interface OverviewTopic {
  topic: string;
  count: number;
}

export interface PresenceOverviewResponse {
  state: "ready";
  network: { key: string; label: string };
  window: { from: string; to: string; days: number; prior: { from: string; to: string } };
  scope: "all" | "place";
  places: OverviewPlace[];
  allPlaces: ShopRef[];
  totals: Record<FigureKey, FigureTotal>;
  rating: { value: number | null; reviews: number };
  listingScore: { average: number | null; shops: number; read: number; of: number };
  reviewsWaiting: number | null;
  reputation: { newReviews: number | null; replies: number | null; medianReplyMs: number | null; repliedWithinDay: { within: number; timed: number } | null } | null;
  did: {
    /** The four reply figures are null when the reviews summary could not be read; the three counts after them are null when their own read failed. */
    repliesPublished: number | null;
    repliesDrafted: number | null;
    repliesByItself: number | null;
    /** Saved replies used in the window; absent from an older answer. */
    repliesFromSaved?: number | null;
    postsPublished: number | null;
    holidayHoursPrepared: number | null;
    spamMarked: number | null;
    bestOutcome: { text: string; field: string | null } | null;
  } | null;
  /** The commonest praise and complaint themes of the window (the reviews summary's). Null or absent: nothing to show. */
  topics?: { praise: OverviewTopic[]; complaints: OverviewTopic[] } | null;
  foundBy: import("@/lib/presence-found-by").FoundByResponse | null;
  /** "Words you do not show up for" (one shop only). Null or absent: nothing to show. */
  uncoveredWords?: { month: string; terms: Array<{ term: string; searches: number; missing: string[] }> } | null;
  failed: OverviewPart[];
}

export type PresenceOverviewAnswer = PresenceOverviewResponse | { state: "not_connected" | "needs_location" };

export const OVERVIEW_QUERY_KEY = ["presence-overview"] as const;
export const overviewQueryKey = (businessId: string | undefined, from: string, to: string, location: string | undefined, network: string | undefined) =>
  [...OVERVIEW_QUERY_KEY, businessId ?? "none", from, to, location ?? "all", network ?? "default"] as const;

/** The longest custom range the api reads. */
export const OVERVIEW_MAX_DAYS = 90;

/** The tiles, in the order the page draws them. `metric` is the neutral key a network declares (`declaredMetrics`). */
export const OVERVIEW_TILES = [
  { key: "calls", label: "Calls", one: "taps on Call in your listing" },
  { key: "directions", label: "Directions", one: "route requests to your listing" },
  { key: "websiteClicks", label: "Website clicks", one: "taps through to your website" },
  { key: "views", label: "Profile views", one: "all views of your listing together" },
] as const satisfies ReadonlyArray<{ key: FigureKey; label: string; one: string }>;

const shopName = (s: ShopRef): string => s.title?.trim() || s.locationName;
/** "24 Dec" from a UTC date. */
const dayWords = (d: string): string => new Date(`${d}T00:00:00.000Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const count = (n: number): string => fmtNum(n);

/**
 * The line under the Profile views tile. The split only when the api says the WHOLE window has it (it adds up to the total beside it); otherwise
 * the fallback ("Search and Maps together" where the network declares the split, else the neutral words), never "Maps 0".
 */
export function viewsSplitLine(t: Pick<FigureTotal, "split">, fallback: string, formatNumber: (n: number) => string = count): string {
  return t.split ? `Maps ${formatNumber(t.split.maps)} · Search ${formatNumber(t.split.search)}` : fallback;
}

/** "Kochi 182 · Bengaluru 62": the shops behind a total, the biggest first. Empty when only one shop is behind it. */
export function shopsBehind(t: Pick<FigureTotal, "byShop">, formatNumber: (n: number) => string = count): string {
  if (t.byShop.length < 2) return "";
  return [...t.byShop]
    .sort((a, b) => b.value - a.value || shopName(a).localeCompare(shopName(b)))
    .map((s) => `${shopName(s)} ${formatNumber(s.value)}`)
    .join(" · ");
}

/** The honest line about days: nothing when every day of the window is counted, else how many and which shop lacks the rest. */
export function daysNote(t: Pick<FigureTotal, "days" | "left" | "missingDays"> & Partial<Pick<FigureTotal, "through" | "change">>, windowTo?: string): string | null {
  const parts: string[] = [];
  if (t.through && windowTo && t.through < windowTo) parts.push(`Figures are in up to ${dayWords(t.through)}`);
  if (t.days.current > 0 && t.days.current < t.days.window) parts.push(`Counted over ${t.days.current} of ${t.days.window} days, the days every shop has figures for`);
  const notCompared = t.change?.notCompared ?? [];
  if (notCompared.length) parts.push(`${notCompared.map(shopName).join(", ")} ${notCompared.length === 1 ? "has" : "have"} no figures for the window before, so ${notCompared.length === 1 ? "it is" : "they are"} left out of the change`);
  const lack = t.missingDays.slice(0, 2).map((s) => `${shopName(s)} has no figures for ${s.missing} ${s.missing === 1 ? "day" : "days"}`);
  if (lack.length) parts.push(lack.join(", "));
  if (t.left.length) parts.push(`${t.left.map(shopName).join(", ")} sent no figure yet and is not counted`);
  return parts.length ? `${parts.join(". ")}.` : null;
}

/** The change against the window before; none when either side has no figure or compare is off. */
export function tileDelta(t: Pick<FigureTotal, "current" | "prior" | "change">, compare: boolean, vs: string): TileDelta | undefined {
  // an older api sends no `change`: its `current` and `prior` were already over the same days
  return compare ? deltaOf(t.change ? t.change.current : t.current, t.prior, { vs }) : undefined;
}

/** "6 hours", "40 minutes", "2 days": the median reply time in words. */
export function replyTimeWords(ms: number): string {
  const min = Math.round(ms / 60_000);
  if (min < 1) return "under a minute";
  if (min < 60) return `${min} ${min === 1 ? "minute" : "minutes"}`;
  const h = Math.round(ms / 3_600_000);
  if (h < 48) return `${h} ${h === 1 ? "hour" : "hours"}`;
  const d = Math.round(ms / 86_400_000);
  return `${d} days`;
}

/** The reply speed as a pill: Fast within a day, Slow beyond 3 days, else nothing to say. */
export function replySpeed(ms: number): { label: string; tone: "ok" | "high" | "med" } {
  if (ms <= 86_400_000) return { label: "Fast", tone: "ok" };
  if (ms > 3 * 86_400_000) return { label: "Slow", tone: "high" };
  return { label: "A day or two", tone: "med" };
}

const plural = (n: number, one: string, many: string): string => (n === 1 ? one : many);

export interface DidRow {
  key: string;
  title: string;
  detail?: string;
}

/** "What Peakhour did": only what happened (a row with nothing to say is left out), in plain words. */
export function didRows(d: NonNullable<PresenceOverviewResponse["did"]>, medianReplyMs: number | null): DidRow[] {
  const rows: DidRow[] = [];
  // a null count is a read that failed: its row is left out (the card says so), never drawn as zero
  const published = d.repliesPublished ?? 0;
  const itself = d.repliesByItself ?? 0;
  const drafted = d.repliesDrafted ?? 0;
  if (published > 0 || drafted > 0) {
    // always whole sentences: how many were published (with how they were sent in brackets), and how many drafts wait for a person
    const parts: string[] = [];
    if (published > 0) {
      const how: string[] = [];
      if (itself > 0) how.push(`${itself} sent by itself`);
      if ((d.repliesFromSaved ?? 0) > 0) how.push(`${d.repliesFromSaved} from a saved reply`);
      parts.push(`${published} ${plural(published, "review reply was", "review replies were")} published${how.length ? ` (${how.join(", ")})` : ""}`);
    }
    if (drafted > 0) parts.push(`${drafted} ${plural(drafted, "reply", "replies")} waiting for you to check`);
    rows.push({ key: "replies", title: parts.join(", "), ...(medianReplyMs !== null ? { detail: `Median reply ${replyTimeWords(medianReplyMs)}` } : {}) });
  }
  const posts = d.postsPublished ?? 0;
  const holiday = d.holidayHoursPrepared ?? 0;
  const spam = d.spamMarked ?? 0;
  if (posts > 0) rows.push({ key: "posts", title: `Published ${posts} ${plural(posts, "update", "updates")} on your profile` });
  if (holiday > 0) rows.push({ key: "holiday", title: `Prepared holiday hours ${holiday === 1 ? "once" : `${holiday} times`}` });
  if (spam > 0) rows.push({ key: "spam", title: `Marked ${spam} ${plural(spam, "review", "reviews")} as likely spam`, detail: "Only the network can remove it. Open it and press Report there." });
  if (d.bestOutcome) rows.push({ key: "outcome", title: d.bestOutcome.text });
  return rows;
}

/** A Presence page link that keeps the place and the network this page is about (a link to Reviews or Listing from one shop must open THAT shop). */
export function scopedHref(path: string, s: { location?: string | null | undefined; network?: string | null | undefined }, hash?: string): string {
  const q = new URLSearchParams();
  if (s.location) q.set("location", s.location);
  if (s.network) q.set("network", s.network);
  const qs = q.toString();
  return `${path}${qs ? `?${qs}` : ""}${hash ? `#${hash}` : ""}`;
}

/** The place an answer is about, for links: the one shop's name, or none when it covers every shop. */
export const answerScope = (o: Pick<PresenceOverviewResponse, "scope" | "places" | "network">): { location: string | undefined; network: string } => ({ location: o.scope === "place" ? o.places[0]?.locationName : undefined, network: o.network.key });

/** "All 3 shops" in the switcher. */
export const allShopsLabel = (n: number): string => `All ${n} shops`;

/** The place the page is about: `?location=` when it names a place the business has, "all" for several places with none named, else the only place. */
export function pickedPlace(asked: string | null | undefined, places: readonly ShopRef[]): string | undefined {
  if (places.length === 0) return undefined;
  if (asked && asked !== "all" && places.some((p) => p.locationName === asked)) return asked;
  return places.length > 1 ? undefined : places[0]!.locationName;
}

/** Words for the shops table's need cell. */
export const NEED_TONE: Record<NeedLevel, "crit" | "high" | "ok"> = { urgent: "crit", high: "high", ok: "ok" };
