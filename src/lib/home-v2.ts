/**
 * The pure decisions behind Home V2 and Content home (lane HOME): the words on a Do next row, what Do later and Ignore say, which
 * performance tiles a business gets, and where the Setup card goes. No React, so each is unit tested.
 */
import { deltaOf, type TileDelta } from "@/components/console/tile";
import type { DoNextJobWire, HomeIdeasWire, HomeSetupWire, IdeaUnlockWire } from "@/lib/api/do-next";
import type { HomeTilesWire } from "@/lib/api/console-home";
import { formatStoreMoney } from "@/lib/home-overview";
import { COMMERCE_WINDOW_DAYS } from "@/lib/commerce-window";
import { dayInZone } from "@/lib/orders-window";
import { fmtNum } from "@/lib/number-format";

import { formatInBusinessZone } from "@/lib/zoned-format";
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** "2h 10m", "38 min", "3 days": a span in the shortest honest words. */
export function spanWords(ms: number): string {
  const m = Math.max(Math.round(ms / MIN), 0);
  if (m < 60) return `${Math.max(m, 1)} min`;
  if (m < 24 * 60) {
    const h = Math.floor(m / 60);
    const r = m % 60;
    return r && h < 10 ? `${h}h ${r}m` : `${h} ${h === 1 ? "hour" : "hours"}`;
  }
  const d = Math.floor(m / (24 * 60));
  return `${d} ${d === 1 ? "day" : "days"}`;
}

/** The weekday, and the time when it is within a week ("Thu, 9:00 am"). */
function dayWord(at: Date, now: Date, locale?: string): string {
  const sameWeek = at.getTime() - now.getTime() < 7 * DAY;
  const day = formatInBusinessZone(at, locale, { weekday: "short" });
  if (!sameWeek) return formatInBusinessZone(at, locale, { day: "numeric", month: "short" });
  return `${day}, ${formatInBusinessZone(at, locale, { hour: "numeric", minute: "2-digit" })}`;
}

/**
 * The bold time words on a Do next row: a deadline ("Reply by in 2h 10m" reads "Reply in 2h 10m"; "Expires Wed"), else how long it has waited
 * ("Waiting 4 hours"). Null when the api gave neither: nothing is guessed.
 */
export function lateWords(job: Pick<DoNextJobWire, "since" | "due" | "dueLabel" | "cls">, now: Date, locale?: string): string | null {
  if (job.due) {
    const due = new Date(job.due);
    if (!Number.isNaN(due.getTime())) {
      const left = due.getTime() - now.getTime();
      const label = job.dueLabel ?? "Due";
      if (left <= 0) return label === "Reply by" ? "Reply is overdue" : label === "Expires" ? "Expired" : label === "Access ends" ? "Access has ended" : "Overdue";
      if (left < DAY) return label === "Reply by" ? `Reply in ${spanWords(left)}` : `${label} in ${spanWords(left)}`;
      return `${label} ${dayWord(due, now, locale)}`;
    }
  }
  if (job.since) {
    const t = new Date(job.since).getTime();
    if (!Number.isNaN(t)) return `Waiting ${spanWords(Math.max(now.getTime() - t, 0))}`;
  }
  return null;
}

export { LATER_WORD, LATER_TOAST, IGNORE_TOAST, canIgnore } from "@/lib/do-next-words";

/** Do next shows five rows, then "Show N more". */
export const DO_NEXT_SHOWN = 5;

// ── Performance tiles ──────────────────────────────────────

export interface TileModel {
  key: string;
  label: string;
  href: string;
  /** The formatted number; null when `na` says why there is none. Never a 0 for an unreadable number. */
  value: string | null;
  na?: string;
  /** "Trying again" under a failed tile. */
  note?: string;
  delta?: TileDelta;
  /** Plain words after the delta: "from ₹1,57,000". */
  from?: string;
  /** The days the figure covers, printed on the tile ("1–30 Dec"; a source that cannot read today says "to yesterday"). */
  dates?: string;
  series?: number[];
  /** This tile alone is still being read: it shows a placeholder while the other tiles are already drawn. */
  pending?: boolean;
}

export interface GaInput {
  connected: boolean;
  pending?: boolean;
  sessions: number | null;
  /** Sessions of the window before GA's own window; only meaningful when `windowDays` equals the page window. */
  prevSessions: number | null;
  period?: string | null;
  /** The days Google Analytics' figure covers (its own choice among 7, 28, 30, 90). */
  windowDays?: number | null;
}

export interface TileInput {
  /** The page window as a query string ("" for the default), so a tile's link opens its page on the SAME window. */
  windowQuery?: string;
  tiles: HomeTilesWire | undefined;
  tilesFailed: boolean;
  ga: GaInput | null | undefined;
  gaFailed: boolean;
  locale?: string;
  compare: boolean;
  /** The page window, in days: Google Analytics' change is shown only when it covers the same days. */
  days?: number;
  /** The business zone, so the results link is built on the same days the tiles read. */
  zone?: string | null;
  /** "vs prior 27 days": the real length of the span Post views covers. */
  viewsCompareLabel?: string;
  /** Post views: the SAME figure as the Views tile on Content home and Results (`contentViews`). Absent for a business with a store, or with no channel connected. */
  views?: { state: "loading" | "ok" | "na"; now: number | null; prev: number | null; na: string | null; note?: string | null; atLeast?: boolean; channels?: readonly string[] } | null;
}

// the second argument is ignored: the locale is the person's, set once (lib/number-format.ts)
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const nf = (n: number, locale?: string) => fmtNum(n, undefined, locale);
const arrowless = (d: TileDelta | undefined, from: string | undefined) => ({ ...(d ? { delta: d } : {}), ...(from ? { from } : {}) });
const hasSeries = (s: number[] | null | undefined): s is number[] => !!s && s.length >= 2;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * The days a figure covers, both inclusive, as the tile prints them: "1–30 Dec", "24 Nov – 23 Dec", or with the year when the two days are in different years. Pure: it reads the written dates, never a zone.
 */
export function formatDayRange(from: string | undefined | null, to: string | undefined | null): string | undefined {
  const m = (s: string | undefined | null) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? { y: Number(s.slice(0, 4)), m: Number(s.slice(5, 7)), d: Number(s.slice(8, 10)) } : null);
  const a = m(from);
  const b = m(to);
  if (!a || !b || a.m < 1 || a.m > 12 || b.m < 1 || b.m > 12) return undefined;
  if (a.y !== b.y) return `${a.d} ${MONTHS[a.m - 1]} ${a.y} – ${b.d} ${MONTHS[b.m - 1]} ${b.y}`;
  if (a.m === b.m) return a.d === b.d ? `${a.d} ${MONTHS[a.m - 1]}` : `${a.d}–${b.d} ${MONTHS[a.m - 1]}`;
  return `${a.d} ${MONTHS[a.m - 1]} – ${b.d} ${MONTHS[b.m - 1]}`;
}

/** The query string that opens a page on the window Home shows: "" for the default (30 days), `?window=7d` / `90d`, or the custom days. Compare off is carried. */
export function windowQueryOf(rawDays: number | undefined, compare: boolean, now: Date = new Date(), opts: { custom?: { from: string; to: string } | null; zone?: string | null } = {}): string {
  const days = rawDays === undefined ? undefined : Math.min(Math.max(Math.floor(rawDays), 1), 90);
  const q = new URLSearchParams();
  // ★A CUSTOM RANGE IS CARRIED AS PICKED (its own from and to), not rebuilt from a day count
  if (opts.custom) {
    q.set("window", "custom");
    q.set("from", opts.custom.from);
    q.set("to", opts.custom.to);
  } else if (days === 7) q.set("window", "7d");
  else if (days === 90) q.set("window", "90d");
  else if (days !== undefined && days !== COMMERCE_WINDOW_DAYS) {
    // the business's today (its zone), not the browser's or UTC's
    const to = new Date(`${dayInZone(now, opts.zone ?? null)}T00:00:00.000Z`);
    q.set("window", "custom");
    q.set("from", new Date(to.getTime() - (days - 1) * 86_400_000).toISOString().slice(0, 10));
    q.set("to", to.toISOString().slice(0, 10));
  }
  if (!compare) q.set("compare", "off");
  const s = q.toString();
  return s ? `?${s}` : "";
}

/** Content Results for the window Home shows, in Results' own window parameters, so the figure there is the one on Home. */
export function resultsHref(rawDays: number | undefined, compare: boolean, now: Date = new Date(), zone: string | null = null): string {
  // ★built on windowQueryOf, so the dates are the BUSINESS zone's (never the browser's or UTC's) and the same N days Home reads
  return `/dashboard/content/results${windowQueryOf(rawDays, compare, now, { zone })}`;
}

/** Only still-pending tiles: the block stays a skeleton (never the "connect" message, never a layout jump) until the tile settles. */
export const onlyPending = (tiles: readonly TileModel[]): boolean => tiles.length > 0 && tiles.every((x) => x.pending === true);

/**
 * Up to five tiles for this business: Sales, Orders and Average order when a store's orders are readable; Site visits when Google Analytics is
 * connected (a store without it gets a tile that says what to connect); Leads, called Enquiries when there is no store; Post views for a business
 * without a store when a platform shares them. A part that cannot be read says why. With nothing connected and nothing counted: an empty list,
 * and the page says the numbers come after you connect.
 */
export function selectTiles(i: TileInput): TileModel[] {
  const t = i.tiles;
  const out: TileModel[] = [];
  const store = t?.sales.store;
  const hasStore = !!t && store?.now != null;
  const storeConnected = !!t && t.currency !== null;
  const money = (minor: number) => formatStoreMoney(minor, t!.currency!, i.locale);
  const cmp = i.compare;
  const wq = i.windowQuery ?? "";
  const commerceHref = `/dashboard/commerce${wq}`;
  // FIGS: every figure tile prints the days it covers (the business zone's days, from the api)
  const dates = formatDayRange(t?.days?.from, t?.days?.to);

  if (i.tilesFailed) {
    out.push({ key: "sales", label: "Sales", href: commerceHref, value: null, na: "Couldn't load", note: "Trying again" });
  } else if (t && storeConnected) {
    if (hasStore) {
      const d = cmp ? deltaOf(store!.now!.valueMinor, store!.prev?.valueMinor, { vs: undefined }) : undefined;
      // FIGS: sales value is PAID orders only, and says so
      out.push({ key: "sales", label: "Sales", href: commerceHref, value: money(store!.now!.valueMinor), note: "Paid orders only", ...(dates ? { dates } : {}), ...arrowless(d, cmp && store!.prev ? `from ${money(store!.prev.valueMinor)}` : undefined), ...(hasSeries(t.series?.sales) ? { series: t.series!.sales! } : {}) });
      if (t.orders?.now != null) {
        const od = cmp ? deltaOf(t.orders.now, t.orders.prev, {}) : undefined;
        // FIGS: placed and paid orders are both shown ("11 orders · 3 paid"); cancelled and test orders are in neither
        const placed = t.ordersPlaced?.now ?? null;
        const prevPlaced = t.ordersPlaced?.prev ?? null;
        const shown = placed ?? t.orders.now;
        const prevShown = placed !== null ? prevPlaced : t.orders.prev;
        const od2 = cmp ? deltaOf(shown, prevShown, {}) : od;
        out.push({ key: "orders", label: "Orders", href: commerceHref, value: nf(shown, i.locale), ...(placed !== null ? { note: `${nf(t.orders.now, i.locale)} paid` } : {}), ...(dates ? { dates } : {}), ...arrowless(od2, cmp && prevShown != null ? `from ${nf(prevShown, i.locale)}` : undefined), // ★the sparkline is PAID orders per day while the figure is PLACED: a line that does not match its number is dropped when placed is shown (the api sends no placed series)
      ...(placed === null && hasSeries(t.series?.orders) ? { series: t.series!.orders! } : {}) });
      }
      if (t.avgOrderMinor?.now != null) {
        const ad = cmp ? deltaOf(t.avgOrderMinor.now, t.avgOrderMinor.prev, {}) : undefined;
        out.push({ key: "avg", label: "Average order", href: commerceHref, value: money(t.avgOrderMinor.now), note: "Paid orders only", ...(dates ? { dates } : {}), ...arrowless(ad, cmp && t.avgOrderMinor.prev != null ? `from ${money(t.avgOrderMinor.prev)}` : undefined) });
      }
    } else {
      out.push({ key: "sales", label: "Sales", href: commerceHref, value: null, na: store?.reason ?? "Store sales are not readable yet" });
    }
  }

  const g = i.ga;
  if (i.gaFailed) out.push({ key: "visits", label: "Site visits", href: "/dashboard/website/traffic", value: null, na: "Couldn't load", note: "Trying again" });
  else if (g && g.connected && g.sessions !== null) {
    // GA reads its own window. Its change is shown only when that window is the page's; otherwise the tile says GA's own period and no change.
    const sameWindow = i.days !== undefined && g.windowDays === i.days;
    const d = cmp && sameWindow ? deltaOf(g.sessions, g.prevSessions, {}) : undefined;
    const from = d && g.prevSessions != null ? `from ${nf(g.prevSessions, i.locale)}` : g.period ? `Google Analytics · ${g.period}` : undefined;
    // Google Analytics reads complete days up to yesterday: the tile says so
    out.push({ key: "visits", label: "Site visits", href: "/dashboard/website/traffic", value: nf(g.sessions, i.locale), note: "To yesterday", ...arrowless(d, from) });
  } else if (g && g.connected && g.pending) {
    out.push({ key: "visits", label: "Site visits", href: "/dashboard/website/traffic", value: null, na: "Google Analytics is still reading your site" });
  } else if (g && g.connected && !g.pending) {
    out.push({ key: "visits", label: "Site visits", href: "/dashboard/website/traffic", value: null, na: "No visits reported yet" });
  } else if (g && !g.connected && storeConnected) {
    out.push({ key: "visits", label: "Site visits", href: "/dashboard/integrations", value: null, na: "Connect Google Analytics" });
  }

  if (t && !i.tilesFailed) {
    const ld = cmp ? deltaOf(t.leads.now, t.leads.prev, { asPoints: true }) : undefined;
    const quiet = t.leads.now === 0 && t.leads.prev === 0;
    // A business with nothing at all counted (no store, no analytics, no leads) has no numbers yet: the page says so instead of a row of zeros.
    if (out.length > 0 || !quiet) {
      out.push({ key: "leads", label: "Leads", href: "/dashboard/leads", value: nf(t.leads.now, i.locale), ...(dates ? { dates } : {}), ...(t.leads.now === 0 ? { note: "None in these " + t.windowDays + " days" } : {}), ...arrowless(ld, cmp ? `from ${nf(t.leads.prev, i.locale)}` : undefined), ...(hasSeries(t.series?.leads) ? { series: t.series!.leads } : {}) });
    }
    // Post views = the channels' own reported views, never a sum of per-post measurements (that read is empty for most businesses). No sparkline: the channel reads give no daily series.
    const pv = i.views;
    if (!storeConnected && pv && pv.state === "loading") {
      out.push({ key: "views", label: "Post views", href: resultsHref(i.days, cmp, undefined, i.zone), value: null, pending: true });
    } else if (!storeConnected && pv) {
      if (pv.now !== null) {
        const vd = cmp ? deltaOf(pv.now, pv.prev, {}) : undefined;
        out.push({ key: "views", label: "Post views", href: resultsHref(i.days, cmp, undefined, i.zone), value: nf(pv.now, i.locale) + (pv.atLeast ? "+" : ""), note: [pv.note ? `${pv.note} · impressions, up to yesterday` : "Impressions, up to yesterday", pv.channels?.includes("x") ? "the latest 2 days may still read low (X reports late)" : "", cmp && pv.prev != null ? i.viewsCompareLabel : ""].filter(Boolean).join(" · "), ...arrowless(vd, cmp && pv.prev != null ? `from ${nf(pv.prev, i.locale)}` : undefined) });
      } else {
        out.push({ key: "views", label: "Post views", href: resultsHref(i.days, cmp, undefined, i.zone), value: null, na: pv.na ?? "No platform has shared views yet" });
      }
    }
  }
  return out.slice(0, 5);
}

/**
 * What Home waits for: the tiles and Google Analytics, and (for the Performance row only) whether a Post views tile exists. The slow channel reads behind it hold back nothing: the other tiles draw at once and
 * only the Post views tile shows a placeholder (`pending`). Setup never counts or waits for the Post views tile, so it never moves for it.
 */
export function homeLoading(i: { tilesPending: boolean; gaPending: boolean; viewsUnresolved: boolean }): { settled: boolean; performanceLoading: boolean } {
  const settled = !i.tilesPending && !i.gaPending;
  // the row also waits until it is known whether a Post views tile exists (a quick read of the connected channels), so the tile is never inserted after the row has drawn
  return { settled, performanceLoading: !settled || i.viewsUnresolved };
}

/** Tiles that carry a real number: Setup moves down once two have data. */
export const tilesWithData = (tiles: readonly TileModel[]): number => tiles.filter((x) => x.value !== null).length;

// ── Setup ──────────────────────────────────────────────────

export type SetupPlace = "hidden" | "top" | "bottom";

/**
 * Where the Setup card goes. Under the greeting for a new business; at the bottom once one account is connected and at least two numbers have data;
 * gone when the steps that fit this business are done. While the read is pending or failed it is hidden (it never claims a state it did not read).
 */
export function setupPlacement(setup: HomeSetupWire | undefined, numbersWithData: number): SetupPlace {
  if (!setup || setup.relevantCount === 0) return "hidden";
  // a step whose read failed (done: null) is not a to-do: with nothing left that is known to be undone, the card is gone
  if (outstandingSteps(setup).length === 0) return "hidden";
  return setup.accountsConnected === true && numbersWithData >= 2 ? "bottom" : "top";
}

/** Setup waits for the numbers to settle, so it does not jump from the top to the bottom when they arrive. */
export const setupPlace = (settled: boolean, setup: HomeSetupWire | undefined, numbersWithData: number): SetupPlace => (settled ? setupPlacement(setup, numbersWithData) : "hidden");

/** A work-log read whose answer is not the summary shape is an error, never "nothing happened". */
export const summaryStatus = (status: "ok" | "error" | "loading", hasShape: boolean): "ok" | "error" | "loading" => (status === "ok" && !hasShape ? "error" : status);

/** Visits that came from posts: Google Analytics' Organic Social sessions. A reason only when Google Analytics is not connected, still reading, or could not be read. */
export function postVisits(ga: { connected: boolean; pending?: boolean; channels?: Array<{ channel: string; sessions: number }> } | undefined, failed: boolean): { value: number } | { na: string } {
  if (failed || !ga) return { na: "Couldn't read site visits" };
  if (!ga.connected) return { na: "Connect Google Analytics to count visits from your posts" };
  if (ga.pending || !ga.channels) return { na: "Google Analytics is still reading your site" };
  return { value: organicSocialSessions(ga.channels) };
}

const organicSocialSessions = (channels: ReadonlyArray<{ channel: string; sessions: number }>): number => channels.filter((c) => /organic social/i.test(c.channel)).reduce((t, c) => t + c.sessions, 0);

/**
 * Organic Social sessions in the window BEFORE the one shown, for the Site visits tile's change figure.
 * null (so no figure, never a zero) when the comparison was not asked for or is not available, when the api did not say it has earlier channel rows
 * (`channelsAvailable` true), or when Organic Social is not among them: a channel missing from the earlier list is "no earlier figure", not 0.
 */
export function postVisitsPrior(ga: { compare?: { available: boolean; channelsAvailable?: boolean; channels?: Array<{ channel: string; sessions: number }> } } | undefined): number | null {
  const c = ga?.compare;
  if (!c || !c.available || c.channelsAvailable !== true || !c.channels) return null;
  const rows = c.channels.filter((x) => /organic social/i.test(x.channel));
  return rows.length === 0 ? null : rows.reduce((t, x) => t + x.sessions, 0);
}

export const SETUP_COPY: Record<HomeSetupWire["steps"][number]["key"], { title: string; text: string; button: string; href: string }> = {
  store: { title: "Connect your store", text: "Shopify, WooCommerce or your own site", button: "Connect", href: "/dashboard/integrations" },
  accounts: { title: "Connect your social and ad accounts", text: "Instagram, Facebook, Google and more", button: "Connect", href: "/dashboard/integrations" },
  leadform: { title: "Check that your lead form works", text: "Send yourself a test lead", button: "Send a test", href: "/dashboard/leads" },
  limits: { title: "Set limits for Peakhour", text: "What it may do and spend by itself", button: "Set limits", href: "/dashboard/settings/autonomy" },
  team: { title: "Invite your team", text: "Give each person their area", button: "Invite", href: "/dashboard/settings/team" },
};

export const SETUP_SHOWN = 3;

/** The steps still to do, in order (done and irrelevant ones are not listed). */
export function outstandingSteps(setup: HomeSetupWire): HomeSetupWire["steps"] {
  return setup.steps.filter((s) => s.relevant && s.done === false);
}

// ── Quick actions ──────────────────────────────────────────

export interface QuickAction { icon: string; title: string; text: string; href: string }

const ON: QuickAction[] = [
  { icon: "post", title: "Create a post", text: "for any channel", href: "/dashboard/content/create" },
  { icon: "img", title: "Make an image", text: "for a post or an ad", href: "/dashboard/studio/new" },
  { icon: "offer", title: "Create an offer", text: "for your store", href: "/dashboard/commerce/offers?tab=describe" },
  { icon: "star", title: "Get more reviews", text: "on Google", href: "/dashboard/presence/reviews" },
];
const FIRST: QuickAction[] = [
  { icon: "post", title: "Write your first post", text: "Content", href: "/dashboard/content/create" },
  { icon: "img", title: "Make a product image", text: "Studio", href: "/dashboard/studio/new" },
  { icon: "book", title: "Get post ideas", text: "Plan", href: "/dashboard/content/plan" },
  { icon: "chat", title: "Set up your assistant", text: "It answers shoppers", href: "/dashboard/commerce/assistant" },
];
const NO_STORE: QuickAction[] = [
  ON[0]!,
  ON[3]!,
  ON[1]!,
  { icon: "lead", title: "Add a lead form", text: "for trial classes", href: "/dashboard/leads" },
];

/** Shortcuts start as first steps and later follow what the business does: first steps while nothing is connected, no-store set without a store. */
export function quickActions(i: { accountsConnected: boolean | null; storeConnected: boolean | null }): QuickAction[] {
  if (i.accountsConnected === false && i.storeConnected !== true) return FIRST;
  if (i.storeConnected === false) return NO_STORE;
  return ON;
}

export const IDEA_ASK_PLACEHOLDER = "Ask a question or tell Peakhour what to do";

/** "updated just now", "updated 12 min ago". */
export function updatedWord(updatedAt: number, now: number): string {
  const ms = now - updatedAt;
  return ms < MIN ? "updated just now" : `updated ${spanWords(ms)} ago`;
}

/** The peaks suffix on an idea button: "Draft it · 45 Peaks" is `Draft it` plus a 45 Peaks tag. */
export function ideaPrice(peaks: number | null): string | null {
  return peaks === null ? null : `${fmtNum(peaks)} Peaks`;
}

/**
 * "Peakhour is checking holidays and shopping days in India, your best sellers and stock, and questions customers ask."
 * The api sends each phrase already cased for the middle of a sentence, so case is never changed here: trim, drop a trailing full stop, join.
 * Anything that is not a non-empty string is skipped. Null when there is nothing to say.
 */
export function checkingLine(watching: unknown): string | null {
  const parts = (Array.isArray(watching) ? watching : []).filter((w): w is string => typeof w === "string").map((w) => w.trim().replace(/[.\s]+$/, "")).filter(Boolean);
  if (parts.length === 0) return null;
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")}${parts.length > 2 ? "," : ""} and ${parts[parts.length - 1]}`;
  return `Peakhour is checking ${list}.`;
}

/** Unlock rows the card can show: string key, title, line, verb, and an in-app href ("/..." but not "//..."). Anything else is dropped. */
export function readableUnlock(unlock: unknown): IdeaUnlockWire[] {
  if (!Array.isArray(unlock)) return [];
  return unlock.filter(
    (u): u is IdeaUnlockWire => typeof u?.key === "string" && typeof u?.title === "string" && typeof u?.line === "string" && typeof u?.verb === "string" && typeof u?.href === "string" && u.href.startsWith("/") && !u.href.startsWith("//"),
  );
}

/**
 * ★ONE HOME PER JOB (owner rule; found on dev 2026-12-23): while the Setup card is on Home with a store step still to do, the "Connect your store" unlock row is dropped, so the same job is not offered twice.
 * It reads the card's own outstanding steps (`outstandingSteps`), never its own guess. Setup has no country step, so the "country" row always stays. A hidden card or a done step leaves the row as it was.
 */
export function unlockWithoutSetupDuplicates(unlock: IdeaUnlockWire[], setup: HomeSetupWire | undefined, setupCardShown: boolean): IdeaUnlockWire[] {
  if (!setupCardShown || !setup) return unlock;
  const storeOpen = outstandingSteps(setup).some((s) => s.key === "store");
  return storeOpen ? unlock.filter((u) => u.key !== "store") : unlock;
}

/** The ideas answer after one idea is dismissed. `failed` is cleared: the error is for a server answer that had no ideas, not for an emptied card. */
export function withoutIdea(d: HomeIdeasWire | undefined, key: string): HomeIdeasWire | undefined {
  return d ? { ...d, ideas: d.ideas.filter((i) => i.key !== key), failed: [] } : d;
}

// ── Greeting and trend line ────────────────────────────────

/** "Good morning, Tara", "Welcome, Tara" for a business with nothing connected yet. The name is dropped when the account has none. */
export function greeting(opts: { firstName: string | null; hour: number; fresh: boolean }): string {
  const word = opts.fresh ? "Welcome" : opts.hour < 12 ? "Good morning" : opts.hour < 17 ? "Good afternoon" : "Good evening";
  return opts.firstName ? `${word}, ${opts.firstName}` : word;
}

/** The trend line's points in a `w` x `h` box, oldest first; null when there are fewer than two days to draw (a line of one point says nothing). */
export function sparkPoints(series: readonly number[] | undefined, w = 60, h = 18, pad = 3): string | null {
  if (!series || series.length < 2) return null;
  const lo = Math.min(...series);
  const hi = Math.max(...series);
  const n = series.length;
  return series.map((v, i) => `${(2 + (i / (n - 1)) * w).toFixed(1)},${(pad + h - (hi === lo ? 0 : ((v - lo) / (hi - lo)) * h)).toFixed(1)}`).join(" ");
}
