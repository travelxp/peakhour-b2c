import { splitPeriods } from "@/lib/period-series";

/**
 * The pure rules behind the redesigned Website pages (Console redesign, lane L8). No React, so they are unit tested.
 */

/** Where Peakhour's own web pages are published (never "your website"). */
export const WEB_PAGES_HOST = "pages.peakhour.ai";

/** The address a web page is published at. */
export function webPageAddress(slug: string): string {
  return `${WEB_PAGES_HOST}/${slug.replace(/^\/+/, "")}`;
}

export interface CountedIn {
  label: string;
  /** Null when the order is the store's own and has no page to go to. */
  href: string | null;
}

/**
 * Which page owns the orders from a traffic source (rule E6: each order has ONE owner: paid click, then organic tagged link, then store).
 * Google Analytics names the source; this maps it to the page that counts it.
 */
export function countedIn(channel: string): CountedIn {
  const c = channel.toLowerCase();
  if (/organic search/.test(c)) return { label: "Google search", href: "/dashboard/website/search" };
  if (/paid|cross-network|display/.test(c)) return { label: "Growth", href: "/dashboard/growth/working" };
  if (/social|email|video/.test(c)) return { label: "Content", href: "/dashboard/content/results" };
  return { label: "Store", href: null };
}

/** A friendly name for a Google Analytics channel group. */
export function sourceLabel(channel: string): string {
  const c = channel.toLowerCase();
  if (/organic search/.test(c)) return "Google search";
  if (/organic social/.test(c)) return "Your posts";
  if (/^email/.test(c)) return "Your newsletter";
  if (/paid/.test(c)) return "Ads (paid clicks)";
  if (/^direct/.test(c)) return "Typed your address";
  if (/referral/.test(c)) return "Other websites";
  return channel;
}

/** Click rate as a percentage of times shown. Null when nothing was shown (never 0%). */
export function clickRatePct(clicks: number, impressions: number): number | null {
  if (!Number.isFinite(clicks) || !Number.isFinite(impressions) || impressions <= 0) return null;
  return (clicks / impressions) * 100;
}

/** "synced today, 6:10 am" style words from a last-sync time; empty when never synced. */
export function syncedWords(lastSyncAt: string | undefined, format: (iso: string) => string): string {
  if (!lastSyncAt || Number.isNaN(Date.parse(lastSyncAt))) return "";
  return `synced ${format(lastSyncAt)}`;
}

/** The count a Web pages chip shows, and the one-line banner copy. */
export const WEB_PAGES_BANNER = `Where these pages live: ${WEB_PAGES_HOST}/<slug>, one address per page. They are not published on your own website yet.`;

/**
 * The window the page asks the api for. The page's picker gives a number of days (7, 28, 90 or a custom span); the api offers a fixed
 * few, so the SMALLEST offered window that covers the picker is asked for, capped at the biggest. The answer names the window it used
 * (`windowDays`), and the page labels the figures with that, not with the picker.
 */
export function snapApiWindow(days: number, offered: readonly number[]): number {
  const sorted = [...offered].sort((a, b) => a - b);
  return sorted.find((o) => o >= days) ?? sorted[sorted.length - 1];
}

/** Windows `GET /v1/content/analytics-insights` offers, in days. */
export const TRAFFIC_WINDOWS = [7, 28, 30, 90] as const;
/** Windows `GET /v1/content/search-insights` offers for its totals and chart, in days (14 and 56 are double 7 and 28, so a comparison fits). */
export const SEARCH_WINDOWS = [7, 14, 28, 56, 90] as const;

/** Mirror of `ordersMatched` on the analytics-insights answer. */
export type OrdersMatched =
  | { state: "ready"; orders: number; decided: number; matched: number; byChannel: Array<{ channel: string; orders: number }> }
  | { state: "none"; orders: number; matched: null; reason: "no_orders" | "no_verdicts" | "window_too_long" };

/**
 * What the "Orders from the site" tile says. A count only when there is one; a reason in plain words otherwise, never 0 for "unknown".
 * `matched` means the order carried the click id of a visit that came from an ad: an order without one is counted in `orders` only.
 */
export function ordersTile(m: OrdersMatched | null | undefined): { value?: number; na?: string; source?: string } {
  if (!m) return { na: "Orders matched to visits could not be loaded" };
  if (m.state === "none") {
    if (m.reason === "no_orders") return { na: "No orders in this window" };
    if (m.reason === "window_too_long") return { value: m.orders, source: "orders in this window · matching to visits covers the last 90 days only" };
    return { value: m.orders, source: "orders in this window · none has been matched to a visit yet" };
  }
  return { value: m.orders, source: `${m.matched} of ${m.decided} checked orders matched to a visit that came from an ad (by its click id)` };
}

/** Deltas for the Traffic tiles against the window before, from the api's `compare` block. Undefined when there is no comparison. */
export function compareValue(compare: { available: boolean; funnel?: Record<string, number> } | undefined, key: string): number | null {
  if (!compare?.available || !compare.funnel) return null;
  const v = compare.funnel[key];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** One day of Search Console totals, as `GET /v1/content/search-insights` sends them. */
export interface SearchDay {
  date: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}
export interface SearchFigures {
  clicks: number;
  impressions: number;
  /** Clicks as a percentage of times shown; null when nothing was shown (never 0%). */
  ratePct: number | null;
  /** Average position, weighted by times shown; null when nothing was shown. Lower is better. */
  position: number | null;
}

/** The four Google search figures over some days. */
export function searchFigures(days: readonly SearchDay[]): SearchFigures {
  const clicks = days.reduce((a, d) => a + d.clicks, 0);
  const impressions = days.reduce((a, d) => a + d.impressions, 0);
  const weighted = days.reduce((a, d) => a + d.position * d.impressions, 0);
  return { clicks, impressions, ratePct: clickRatePct(clicks, impressions), position: impressions > 0 ? weighted / impressions : null };
}

/**
 * The window's figures from the daily series: the last `n` days, and (when `compare`) the `n` before them. The earlier window is null
 * unless the last 2n days are all there: a series with a hole gets no comparison rather than a wrong one.
 */
export function searchWindow(trend: readonly SearchDay[] | undefined, n: number, compare: boolean): { current: SearchFigures | null; prior: SearchFigures | null; days: SearchDay[]; covered: number } {
  const points = trend ?? [];
  const days = points.slice(-n);
  const current = days.length > 0 ? searchFigures(days) : null;
  const split = compare ? splitPeriods(points as unknown as Array<{ date: string; [k: string]: string | number }>, "clicks", n) : null;
  const prior = split ? searchFigures(points.slice(-2 * n, -n)) : null;
  return { current, prior, days, covered: days.length };
}

/**
 * The PUT body for choosing a Search Console site: the chosen one is the default, every other property already chosen and still verified is kept (with its channel) and is not.
 * A kept property that is no longer verified is dropped: the api refuses the whole body for one unverified site.
 */
export function chooseGscSiteBody(current: ReadonlyArray<{ siteUrl?: string; channel?: string }>, siteUrl: string, verified: readonly string[]) {
  const ok = new Set(verified);
  const kept = current
    .filter((p): p is { siteUrl: string; channel?: string } => !!p.siteUrl && p.siteUrl !== siteUrl && ok.has(p.siteUrl))
    .map((p) => ({ siteUrl: p.siteUrl, ...(p.channel ? { channel: p.channel } : {}), isDefault: false }));
  return { properties: [{ siteUrl, isDefault: true }, ...kept] };
}

// ── Web pages: tabs, row state, expected gain (WEBPAGES) ───────────────────────────────

export type WebPagesTabKey = "needs-you" | "published" | "sent-back" | "all";
export const WEB_PAGES_TABS: ReadonlyArray<{ key: WebPagesTabKey; label: string }> = [
  { key: "needs-you", label: "Needs you" },
  { key: "published", label: "Published" },
  { key: "sent-back", label: "Sent back" },
  { key: "all", label: "All" },
];

/** The tab from `?tab=`; anything unknown is the first tab (what the page opens on). */
export function parseWebPagesTab(raw: string | null | undefined): WebPagesTabKey {
  return WEB_PAGES_TABS.some((t) => t.key === raw) ? (raw as WebPagesTabKey) : "needs-you";
}

/** The "Checked before review" filter from `?check=`; anything else is no filter. */
export function parseWebPagesCheck(raw: string | null | undefined): "passed" | "needs_look" | "" {
  return raw === "passed" || raw === "needs_look" ? raw : "";
}

/** A row's own state: the api names it on the "all" list; on the other lists the tab is the state. */
export function webPageRowState(row: { state?: WebPagesTabKey | null }, tab: WebPagesTabKey): Exclude<WebPagesTabKey, "all"> | null {
  if (row.state) return row.state as Exclude<WebPagesTabKey, "all">;
  return tab === "all" ? null : tab;
}

/**
 * "about +200 clicks a month" when the api has a number; otherwise the plain "not enough data" line. The api sends null until a real source exists
 * (Search Console data for the page, or a stated rule), so no number is ever made up here.
 */
export function expectedGainLine(clicks: number | null | undefined, formatNumber: (n: number) => string): string {
  if (typeof clicks === "number" && Number.isFinite(clicks) && clicks > 0) return `about +${formatNumber(Math.round(clicks))} clicks a month`;
  return "Expected gain: not enough data yet";
}

/** What the tab's list says when it is empty, with no search or filter on. Sent back reads as the design says. */
export function webPagesEmptyCopy(tab: WebPagesTabKey): { title: string; text: string } {
  if (tab === "sent-back") return { title: "Nothing sent back", text: "When you send a page back with a note, Peakhour rewrites it for free and it returns to Needs you." };
  if (tab === "published") return { title: "No page is published yet", text: "Approve a page waiting on you and it goes live on pages.peakhour.ai." };
  if (tab === "all") return { title: "No pages yet", text: "Pick a template below and your first page lands in Needs you for review." };
  return { title: "Nothing is waiting on you", text: "Pick a template below and your first page lands here for review." };
}

/** The line under a read-only page: visits for a published one (never a zero it cannot know), the reason for a sent-back one. Empty when there is nothing true to say. */
export function webPageDetailLine(state: "published" | "sent-back" | null, row: { visits?: number | null; sourceMetadata?: { rejectedReason?: string; freeRewrite?: { status?: string; reason?: string } } }, formatNumber: (n: number) => string): string {
  if (state === "published") return row.visits == null ? "Visits are not counted yet." : `${formatNumber(row.visits)} ${row.visits === 1 ? "visit" : "visits"}`;
  if (state === "sent-back") {
    const why = row.sourceMetadata?.rejectedReason?.trim();
    return [why ? `Why: ${why}` : "", freeRewriteLine(row.sourceMetadata?.freeRewrite)].filter(Boolean).join(" ");
  }
  return "";
}

/** Where the free rewrite of a sent-back page stands. A failure always says why; nothing fails silently. Empty when no rewrite was asked for. */
export function freeRewriteLine(fr: { status?: string; reason?: string } | undefined): string {
  if (!fr?.status) return "";
  if (fr.status === "failed") return `We couldn't rewrite it: ${fr.reason?.trim() || "the writer did not finish."}`;
  if (fr.status === "queued") return "Peakhour is rewriting it for free. The new version lands in Needs you.";
  if (fr.status === "done") return "Rewritten for free. The new version is in Needs you.";
  return "";
}

/** What the toast says after Send back, from the api's `rewrite` answer: the free rewrite is only promised when it was queued. */
export function sendBackMessage(rewrite: string | undefined): string {
  if (rewrite === "queued") return "Sent back. Peakhour is rewriting it for free; the new version lands in Needs you in a few minutes.";
  if (rewrite === "limit_reached") return "Sent back. This page has already been rewritten twice for free, so it won't be rewritten again.";
  if (rewrite === "error") return "Sent back. We could not start the free rewrite; it will not be rewritten.";
  if (rewrite === "no_note") return "Sent back. Add a note next time and Peakhour rewrites it for free.";
  return "Sent back. This page won't be published.";
}

/** Rows of every loaded page, in order, each page once (a row that moved between pages is not drawn twice). */
export function flattenPages<T extends { _id: string }>(pages: ReadonlyArray<{ rows: T[] }> | undefined): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const p of pages ?? []) for (const r of p.rows) if (!seen.has(r._id)) { seen.add(r._id); out.push(r); }
  return out;
}

/** Longest search text, the api's own cap. */
export const WEB_PAGES_SEARCH_MAX = 100;
/** Shortest search text the api runs (MIN_SEARCH_CHARS); shorter is no search at all, here and there. */
export const WEB_PAGES_SEARCH_MIN = 2;
/** The text as typed, cut to the cap. */
export function clampSearch(raw: string): string {
  return raw.slice(0, WEB_PAGES_SEARCH_MAX);
}
/** The search text that is sent and that counts as a filter: trimmed, and empty when shorter than the api's minimum. */
export function effectiveSearch(raw: string): string {
  const t = clampSearch(raw).trim();
  return t.length >= WEB_PAGES_SEARCH_MIN ? t : "";
}

/**
 * The "What to do next" header line: "3 to do · about +640 clicks a month in all". The clicks are the sum of each action's own estimate
 * and are left out when no action has one (never "+0"). Null when there is nothing to do. The api caps the list (`locked` more sit behind the Content
 * subscription), so with some locked it says "Top N to do" and "in these", never "in all" of a list it cut.
 */
export function actionsSummary(actions: ReadonlyArray<{ estMonthlyClicks: number }>, fmt: (n: number) => string = String, locked = 0): string | null {
  if (actions.length === 0) return null;
  const clicks = actions.reduce((t, a) => t + (a.estMonthlyClicks > 0 ? a.estMonthlyClicks : 0), 0);
  const capped = locked > 0;
  return `${capped ? "Top " : ""}${fmt(actions.length)} to do${clicks > 0 ? ` · about +${fmt(clicks)} clicks a month in ${capped ? "these" : "all"}` : ""}`;
}
