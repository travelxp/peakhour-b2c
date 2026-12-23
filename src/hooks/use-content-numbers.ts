"use client";

import { useQuery } from "@tanstack/react-query";
import { metaContentApi, type InsightWindow } from "@/lib/api/meta-content";
import { linkedInContentApi } from "@/lib/api/linkedin-content";
import { tiktokContentApi } from "@/lib/api/tiktok-content";
import { useContentResults, useFollowerSeries } from "@/hooks/use-content-results";
import { needsReauth } from "@/lib/content-comments";
import { feedMayBeCut, inDayRange, linkedInWindowSums, videosMayBeCut, type ContentChannelKey } from "@/lib/content-console";
import type { ConsoleWindow } from "@/components/console/window";

/**
 * The per-channel numbers behind Content home and Content Results: views and engagements for the window and the one before.
 *
 * SOURCES TODAY (one read per channel, each only when the channel is connected):
 *  - Facebook: GET /v1/meta/content/pages/:id/insights (media views, post engagements, followers) for the active Page.
 *  - Instagram: GET /v1/meta/content/instagram/:id/insights (views, interactions, followers) for the active account.
 *  - LinkedIn: GET /v1/linkedin/content/feed, the published posts with their lifetime impressions and reactions; a post counts in the
 *    window it was PUBLISHED in. There is no follower figure.
 *  - TikTok: GET /v1/tiktok/content/insights, recent videos with view counts by create time.
 *  - X: GET /v1/content/post-results, the impressions the platform reported on the window's posts it measured (null when none was measured).
 *  - Newsletter: the same read, the issues' unique opens and clicks. Beehiiv gives opens, not views, so `views` stays null and `opens` carries them.
 *  - LinkedIn followers: GET /v1/content/post-results/followers, the newest daily count the post sync stored.
 *
 * STILL MISSING: nothing counts leads or visits per post; those read the api's own reason and render as "not available". TikTok has no ranked rows.
 */

export interface ChannelNumbers {
  key: ContentChannelKey;
  status: "ok" | "error" | "loading" | "na";
  /** Why there is no number (status "na" or "error"). */
  reason?: string;
  /** The channel's login has expired (409 NEEDS_REAUTH): only reconnecting helps. */
  reauth?: boolean;
  views: number | null;
  prevViews: number | null;
  engagements: number | null;
  prevEngagements: number | null;
  followers: number | null;
  /** Newsletter only: unique opens in the window and the one before (never counted as views). */
  opens?: number | null;
  prevOpens?: number | null;
  /** status "na" because there was nothing to report in the window (no post), not because a figure is missing. */
  quiet?: boolean;
  /** The PREVIOUS window's list was cut (LinkedIn feed, TikTok list): its figure is withheld, and the note says the earlier posts were not all read. */
  prevCut?: boolean;
  /** The figures for the CURRENT window are a lower bound: the list read was cut inside it (newest posts only). */
  cut?: boolean;
  /** Set when the figures cover less than the window ("posts published in the window, newest 50"). */
  note?: string;
}

const NOT_CONNECTED = "Not connected.";
const na = (key: ContentChannelKey, reason: string): ChannelNumbers => ({
  key, status: "na", reason, views: null, prevViews: null, engagements: null, prevEngagements: null, followers: null,
});
const loading = (key: ContentChannelKey): ChannelNumbers => ({
  key, status: "loading", views: null, prevViews: null, engagements: null, prevEngagements: null, followers: null,
});

const yesterday = () => new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()) - 86_400_000).toISOString().slice(0, 10);

const dayMs = (d: string) => Date.parse(`${d}T00:00:00.000Z`);
const DAY = 86_400_000;
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Why a window with no complete day has no figure. */
export const NO_COMPLETE_DAY = "No complete day yet";

/**
 * The ONE span every channel is read over (Facebook, Instagram, LinkedIn, X, TikTok): complete UTC days only, so it ends yesterday at the latest, and the previous window is
 * exactly as long (its start moves later, its end stays). `empty` is true when no day of the window is complete (it ends today and starts today, or lies in the future):
 * nothing is read and every channel says why. Pure; `yesterdayIso` is injectable for tests.
 */
export function completeWindow(w: ConsoleWindow, yesterdayIso: string = yesterday()): ConsoleWindow & { empty: boolean } {
  const to = w.to > yesterdayIso ? yesterdayIso : w.to;
  const empty = to < w.from;
  if (empty) return { ...w, to, prevFrom: null, prevTo: null, days: 0, empty: true };
  const cut = Math.round((dayMs(w.to) - dayMs(to)) / DAY);
  // days out of the span when the window carries none (never "NaN days")
  const total = Number.isFinite(w.days) ? w.days : Math.round((dayMs(w.to) - dayMs(w.from)) / DAY) + 1;
  const prevFrom = w.prevFrom && w.prevTo ? isoDay(Math.min(dayMs(w.prevFrom) + cut * DAY, dayMs(w.prevTo))) : null;
  return { ...w, to, prevFrom, prevTo: prevFrom ? w.prevTo : null, days: total - cut, compareLabel: w.compare ? `vs prior ${total - cut} days` : "", empty: false };
}

const QUERY = { staleTime: 5 * 60_000, refetchOnWindowFocus: false, retry: 1 } as const;

export function useContentNumbers(w: ConsoleWindow, connected: ReadonlySet<ContentChannelKey> | null, opts: { followers?: boolean } = {}): ChannelNumbers[] {
  const cw = completeWindow(w);
  const metaEmpty = cw.empty;
  const cur: InsightWindow = { since: cw.from, until: cw.to };
  const prev: InsightWindow | null = cw.prevFrom && cw.prevTo ? { since: cw.prevFrom, until: cw.prevTo } : null;
  const on = (k: ContentChannelKey) => connected?.has(k) ?? false;

  const fb = useQuery({
    queryKey: ["content-numbers", "facebook", cur.since, cur.until, prev?.since ?? null],
    enabled: on("facebook") && !metaEmpty,
    ...QUERY,
    queryFn: async () => {
      const pages = await metaContentApi.pages();
      const id = pages.activePageId ?? pages.pages[0]?.id;
      if (!id) return null;
      const [now, before] = await Promise.all([
        metaContentApi.pageInsights(id, cur),
        prev ? metaContentApi.pageInsights(id, prev) : Promise.resolve(null),
      ]);
      return { now: now.insights, before: before?.insights ?? null };
    },
  });

  const ig = useQuery({
    queryKey: ["content-numbers", "instagram", cur.since, cur.until, prev?.since ?? null],
    enabled: on("instagram") && !metaEmpty,
    ...QUERY,
    queryFn: async () => {
      const accounts = await metaContentApi.instagramAccounts();
      const id = accounts.activeAccountId ?? accounts.accounts[0]?.id;
      if (!id) return null;
      const [now, before] = await Promise.all([
        metaContentApi.igInsights(id, cur),
        prev ? metaContentApi.igInsights(id, prev) : Promise.resolve(null),
      ]);
      return { now: now.insights, before: before?.insights ?? null };
    },
  });

  const li = useQuery({
    queryKey: ["content-numbers", "linkedin"],
    enabled: on("linkedin") && !cw.empty,
    ...QUERY,
    queryFn: () => linkedInContentApi.feed({ limit: 50 }),
  });

  // X and the newsletter come from the one results read; LinkedIn's follower count from the stored daily series.
  const results = useContentResults(cw, { enabled: (on("x") || on("beehiiv")) && !cw.empty });
  const liFollowers = useFollowerSeries("linkedin", 90, on("linkedin") && (opts.followers ?? true));

  const tt = useQuery({
    queryKey: ["content-numbers", "tiktok"],
    enabled: on("tiktok") && !cw.empty,
    ...QUERY,
    queryFn: () => tiktokContentApi.insights(),
  });

  const out: ChannelNumbers[] = [];

  // LinkedIn
  if (!on("linkedin")) out.push(na("linkedin", "Not connected."));
  else if (cw.empty) out.push(na("linkedin", NO_COMPLETE_DAY));
  else if (li.isError) out.push({ ...na("linkedin", "Couldn't read LinkedIn posts."), status: "error" });
  else if (!li.data) out.push(loading("linkedin"));
  else {
    const now = linkedInWindowSums(li.data.posts, cw.from, cw.to);
    const curCut = feedMayBeCut(li.data.posts, li.data.nextCursor !== null, cw.from);
    // a feed cut inside the previous window undercounts it: no comparison against it (only when a previous window was asked for)
    const cut = !!cw.prevFrom && feedMayBeCut(li.data.posts, li.data.nextCursor !== null, cw.prevFrom);
    const before = cw.prevFrom && cw.prevTo && !cut ? linkedInWindowSums(li.data.posts, cw.prevFrom, cw.prevTo) : null;
    out.push({
      key: "linkedin", status: "ok", views: now.views, prevViews: before ? before.views : null,
      engagements: now.engagements, prevEngagements: before ? before.engagements : null, followers: liFollowers.data?.latest ?? null,
      ...(curCut ? { cut: true } : {}),
      ...(cut ? { prevCut: true } : {}),
      note: cut || curCut ? "Posts published in the window, newest 50 only" : "Posts published in the window",
    });
  }

  // Instagram
  if (!on("instagram")) out.push(na("instagram", "Not connected."));
  else if (metaEmpty) out.push(na("instagram", NO_COMPLETE_DAY));
  else if (ig.isError) out.push({ ...na("instagram", needsReauth(ig.error) ? "Your Instagram login has expired. Reconnect Instagram to see these numbers." : "Couldn't read Instagram numbers."), status: "error", ...(needsReauth(ig.error) ? { reauth: true } : {}) });
  else if (ig.isPending) out.push(loading("instagram"));
  else if (!ig.data) out.push(na("instagram", "No Instagram account is linked."));
  else {
    out.push({
      key: "instagram", status: "ok", views: ig.data.now.views, prevViews: ig.data.before?.views ?? null,
      engagements: ig.data.now.totalInteractions, prevEngagements: ig.data.before?.totalInteractions ?? null,
      followers: ig.data.now.followers,
      ...(ig.data.now.views == null ? { note: "Instagram did not share views for this window" } : {}),
    });
  }

  // Facebook
  if (!on("facebook")) out.push(na("facebook", "Not connected."));
  else if (metaEmpty) out.push(na("facebook", NO_COMPLETE_DAY));
  else if (fb.isError) out.push({ ...na("facebook", needsReauth(fb.error) ? "Your Facebook login has expired. Reconnect Facebook to see these numbers." : "Couldn't read Facebook numbers."), status: "error", ...(needsReauth(fb.error) ? { reauth: true } : {}) });
  else if (fb.isPending) out.push(loading("facebook"));
  else if (!fb.data) out.push(na("facebook", "No Facebook Page is linked."));
  else {
    out.push({
      key: "facebook", status: "ok", views: fb.data.now.mediaViews?.total ?? null, prevViews: fb.data.before?.mediaViews?.total ?? null,
      engagements: fb.data.now.postEngagements?.total ?? null, prevEngagements: fb.data.before?.postEngagements?.total ?? null,
      followers: fb.data.now.followers,
    });
  }

  // X
  if (!on("x")) out.push(na("x", "Not connected."));
  else if (cw.empty) out.push(na("x", NO_COMPLETE_DAY));
  else if (results.isError) out.push({ ...na("x", "Couldn't read X numbers."), status: "error" });
  else if (!results.data) out.push(loading("x"));
  else if (results.data.x.views === null) {
    // no X post in the window is "nothing to report", not a missing figure
    out.push({ ...na("x", results.data.x.posts === 0 ? "No X posts were published in this window." : "X has not shared views for these posts yet."), ...(results.data.x.posts === 0 ? { quiet: true } : {}) });
  } else {
    const xr = results.data.x;
    out.push({
      key: "x", status: "ok", views: xr.views, prevViews: xr.prevViews, engagements: null, prevEngagements: null, followers: null,
      note: xr.measuredPosts < xr.posts ? `Views from ${xr.measuredPosts} of ${xr.posts} posts X has measured` : "Posts published in the window",
    });
  }

  // Threads: Peakhour does not ask for threads_manage_insights, so there are no numbers to show
  out.push(na("threads", on("threads") ? "Threads does not share numbers with Peakhour yet." : "Not connected."));

  // TikTok
  if (!on("tiktok")) out.push(na("tiktok", "Not connected."));
  else if (cw.empty) out.push(na("tiktok", NO_COMPLETE_DAY));
  else if (tt.isError) out.push({ ...na("tiktok", "Couldn't read TikTok numbers."), status: "error" });
  else if (!tt.data) out.push(loading("tiktok"));
  else if (tt.data.missingScopes.length > 0 || !tt.data.account) {
    out.push(na("tiktok", "TikTok shares numbers once its review finishes."));
  } else {
    const sum = (from: string, to: string) =>
      tt.data!.videos
        .filter((v) => v.createTime && inDayRange(new Date(v.createTime * 1000).toISOString(), from, to))
        .reduce((n, v) => n + (v.viewCount ?? 0), 0);
    // an entry the api dropped (not a video object, or no id) may be a missing video in either window: `dropped` counts with `hasMore`
    const more = tt.data.hasMore === undefined ? undefined : tt.data.hasMore || (tt.data.dropped ?? 0) > 0;
    const prevCut = !!cw.prevFrom && videosMayBeCut(tt.data.videos.map((v) => v.createTime), cw.prevFrom, more);
    out.push({
      key: "tiktok", status: "ok", views: sum(cw.from, cw.to), prevViews: cw.prevFrom && cw.prevTo && !prevCut ? sum(cw.prevFrom, cw.prevTo) : null,
      engagements: null, prevEngagements: null, followers: tt.data.account.followerCount ?? null, note: "Recent videos published in the window",
      ...(videosMayBeCut(tt.data.videos.map((v) => v.createTime), cw.from, more) ? { cut: true } : {}),
      ...(prevCut ? { prevCut: true } : {}),
    });
  }

  // Newsletter: opens and clicks, never views
  if (!on("beehiiv")) out.push(na("beehiiv", "Not connected."));
  else if (cw.empty) out.push(na("beehiiv", NO_COMPLETE_DAY));
  else if (results.isError) out.push({ ...na("beehiiv", "Couldn't read newsletter numbers."), status: "error" });
  else if (!results.data) out.push(loading("beehiiv"));
  else if (results.data.newsletter.opens === null) out.push(na("beehiiv", results.data.newsletter.issues === 0 ? "No issue was sent in this window." : "Beehiiv has not shared opens for these issues yet."));
  else {
    const nl = results.data.newsletter;
    out.push({
      key: "beehiiv", status: "ok", views: null, prevViews: null, engagements: null, prevEngagements: null, followers: null,
      opens: nl.opens, prevOpens: nl.prevOpens, note: "Unique opens on issues sent in the window. Beehiiv does not share views",
    });
  }

  return out;
}

/** Sum a figure over the channels that reported it; null when none did (never 0 for "nobody reported"). */
export function sumFigure(rows: readonly ChannelNumbers[], pick: (r: ChannelNumbers) => number | null): number | null {
  let any = false;
  let n = 0;
  for (const r of rows) {
    const v = r.status === "ok" ? pick(r) : null;
    if (v == null) continue;
    any = true;
    n += v;
  }
  return any ? n : null;
}

/**
 * Sum a figure now and before. The change is only given when EVERY channel counted now also reported the window before (otherwise it would compare different
 * sets of channels): then `prev` is null, never a partial sum.
 */
export function sumPair(
  rows: readonly ChannelNumbers[],
  now: (r: ChannelNumbers) => number | null,
  before: (r: ChannelNumbers) => number | null,
): { now: number | null; prev: number | null } {
  let n = 0;
  let p = 0;
  let any = false;
  let complete = true;
  for (const r of rows) {
    if (r.status !== "ok") continue;
    const a = now(r);
    if (a == null) continue;
    any = true;
    n += a;
    const b = before(r);
    if (b == null) complete = false;
    else p += b;
  }
  return { now: any ? n : null, prev: any && complete ? p : null };
}

/** Channels whose numbers can include views (Threads, newsletters and anything not connected cannot). */
export const VIEW_CAPABLE: ReadonlySet<ContentChannelKey> = new Set<ContentChannelKey>(["facebook", "instagram", "linkedin", "x", "tiktok"]);
/** Channels whose numbers can include engagements. */
export const ENGAGEMENT_CAPABLE: ReadonlySet<ContentChannelKey> = new Set<ContentChannelKey>(["facebook", "instagram", "linkedin"]);

/** A channel's reason as a short lower-case fragment for a note: "no account linked", "views not shared yet", "no complete day yet". */
export function shortReason(reason: string, what: string): string {
  if (reason === NO_COMPLETE_DAY) return "no complete day yet";
  if (/\bis linked\b/i.test(reason)) return /\bPage\b/.test(reason) ? "no Page linked" : "no account linked";
  if (/not shared|has not shared|shares numbers once|does not share/i.test(reason)) return `${what} not shared yet`;
  const r = reason.replace(/\.$/, "");
  return r.charAt(0).toLowerCase() + r.slice(1);
}

/** The first reason a connected, capable channel has no figure (not "Not connected", not "nothing to report"), or null. Full wording, for a tile that has no figure. */
export function firstUnavailableReason(numbers: readonly ChannelNumbers[], capable: ReadonlySet<ContentChannelKey>): string | null {
  const isNa = (r: ChannelNumbers) => r.status === "na" && capable.has(r.key) && r.reason && r.reason !== NOT_CONNECTED;
  // only "nothing to report" rows left (no post in the window): their reason is the honest one
  return (numbers.find((r) => isNa(r) && !r.quiet) ?? numbers.find(isNa))?.reason ?? null;
}

/** "Facebook", "Facebook and X", "Facebook, X and LinkedIn": the one way a list of channels is written, in every note and reason. */
export function channelList(names: readonly string[]): string {
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0] ?? "";
}

/** A headline figure over the channels: the sum now, the comparison when complete, and a short note when it is partial or has no comparison (never silently). */
export interface PartialFigure {
  now: number | null;
  prev: number | null;
  note: string | null;
  /** The sum is a lower bound (a channel's list was cut inside the window): shown "3,200+", no change. */
  atLeast: boolean;
}

/**
 * Sum `now` over the channels that report it. A channel in `capable` that failed to read while others reported makes the figure partial: it says so ("Without Facebook
 * (couldn't read it)"); it is left out of both windows, so the change stays over the channels that reported both. A counted channel with no earlier figure also drops the comparison (a partial previous window is misleading), and the note says
 * which ("No comparison: Facebook has no earlier figure"). `compare` false: the comparison was not asked for, so nothing to explain.
 */
export function partialFigure(
  numbers: readonly ChannelNumbers[],
  now: (r: ChannelNumbers) => number | null,
  before: (r: ChannelNumbers) => number | null,
  capable: ReadonlySet<ContentChannelKey>,
  opts: { compare: boolean; channelName: (k: ContentChannelKey) => string; what?: string },
): PartialFigure {
  const v = sumPair(numbers, now, before);
  if (v.now === null) return { now: null, prev: null, note: null, atLeast: false };
  const failed = numbers.filter((r) => r.status === "error" && capable.has(r.key)).map((r) => opts.channelName(r.key));
  const cutNames = numbers.filter((r) => r.status === "ok" && r.cut && capable.has(r.key) && now(r) != null).map((r) => opts.channelName(r.key));
  // a channel that was read but shared no figure while others did is missing from the sum too
  const unshared = numbers.filter((r) => r.status === "ok" && capable.has(r.key) && now(r) == null).map((r) => opts.channelName(r.key));
  // a connected channel that cannot give a figure (no account linked, not shared yet) is missing too, with its own reason
  const unavailable = numbers.filter((r) => r.status === "na" && !r.quiet && capable.has(r.key) && r.reason && r.reason !== NOT_CONNECTED).map((r) => `${opts.channelName(r.key)} (${shortReason(r.reason!, opts.what ?? "views")})`);
  const noPrevNote = (): string | null => {
    const noPrev = numbers.filter((r) => r.status === "ok" && now(r) != null && before(r) == null);
    // a previous list that was cut is worded differently from a real null
    const unread = noPrev.filter((r) => r.prevCut).map((r) => opts.channelName(r.key));
    const missing = noPrev.filter((r) => !r.prevCut).map((r) => opts.channelName(r.key));
    const parts = [
      unread.length > 0 ? `earlier ${channelList(unread)} posts not all read` : null,
      missing.length > 0 ? `${channelList(missing)} ${missing.length > 1 ? "have" : "has"} no earlier figure` : null,
    ].filter((p): p is string => !!p);
    return parts.length > 0 ? `No comparison: ${parts.join("; ")}` : null;
  };
  // a cut current window is a lower bound ("3,200+"): no change
  const atLeast = cutNames.length > 0;
  if (failed.length > 0 || unshared.length > 0 || unavailable.length > 0) {
    const parts = [
      failed.length > 0 ? `${channelList(failed)} (couldn't read ${failed.length > 1 ? "them" : "it"})` : null,
      unshared.length > 0 ? `${channelList(unshared)} (no ${opts.what ?? "views"} shared)` : null,
      ...unavailable,
    ].filter((p): p is string => !!p);
    const notes = parts.map((p, i) => `${i === 0 ? "Without" : "without"} ${p}`);
    // a cut channel is named too, alongside the missing ones
    if (atLeast) notes.push(`newest posts only on ${channelList(cutNames)}`);
    // a missing channel is left out of BOTH windows: the change stays over the channels that reported both
    else if (v.prev === null && opts.compare) {
      const np = noPrevNote();
      if (np) notes.push(np.charAt(0).toLowerCase() + np.slice(1));
    }
    return { now: v.now, prev: atLeast ? null : v.prev, note: notes.join("; "), atLeast };
  }
  if (atLeast) return { now: v.now, prev: null, note: `Newest posts only on ${channelList(cutNames)}`, atLeast: true };
  if (v.prev === null && opts.compare) {
    const np = noPrevNote();
    if (np) return { now: v.now, prev: null, note: np, atLeast: false };
  }
  return { now: v.now, prev: v.prev, note: null, atLeast: false };
}

/** The headline "Views" figure of Content home, Content Results and Home's Post views tile: ONE definition, so the three cannot disagree. */
export interface ContentViews {
  /** The channels whose views are in `now` (state "ok"). */
  channels?: readonly string[];
  state: "loading" | "ok" | "na";
  now: number | null;
  prev: number | null;
  /** Why there is no figure (state "na"): a read that failed is never "no platform has shared views". */
  na: string | null;
  /** state "ok" but the figure is partial or has no comparison: says why. */
  note: string | null;
  /** The figure is a lower bound ("3,200+"). */
  atLeast: boolean;
}

/**
 * Views the connected channels report for the window. `connectedKnown` false means the connected channels are not known yet: loading (unless the summary failed).
 */
export function contentViews(numbers: readonly ChannelNumbers[], opts: { summaryFailed: boolean; connectedKnown: boolean; compare: boolean; channelName: (k: ContentChannelKey) => string }): ContentViews {
  if (opts.summaryFailed) return { state: "na", now: null, prev: null, na: "Couldn't read which channels are connected", note: null, atLeast: false };
  if (!opts.connectedKnown || numbers.some((r) => VIEW_CAPABLE.has(r.key) && r.status === "loading")) return { state: "loading", now: null, prev: null, na: null, note: null, atLeast: false };
  const f = partialFigure(numbers, (r) => r.views, (r) => r.prevViews, VIEW_CAPABLE, opts);
  // which channels the figure counts, so a caveat about one channel (X reports late) is said only when it is in the number
  if (f.now !== null) return { state: "ok", now: f.now, prev: f.prev, na: null, note: f.note, atLeast: f.atLeast, channels: numbers.filter((r) => r.status === "ok" && VIEW_CAPABLE.has(r.key) && r.views != null).map((r) => r.key) };
  const failed = numbers.filter((r) => r.status === "error" && VIEW_CAPABLE.has(r.key)).map((r) => opts.channelName(r.key));
  // every capable channel is unavailable: say the first reason (not "no platform has shared views" when e.g. the window has no complete day)
  const firstReason = firstUnavailableReason(numbers, VIEW_CAPABLE);
  const na = failed.length > 0 ? `Couldn't read views from ${channelList(failed)}` : firstReason ?? "No platform has shared views yet";
  return { state: "na", now: null, prev: null, na, note: null, atLeast: false };
}

/**
 * Engagement rate: engagements over the views of the SAME channels (those that reported both), never over views from channels that cannot report engagements
 * (X, TikTok). Null when none reported both, the views are 0, or an engagement channel failed or shared only one of the two (a partial rate is not shown).
 */
export function engagementRateOf(numbers: readonly ChannelNumbers[]): number | null {
  let e = 0;
  let v = 0;
  let any = false;
  for (const r of numbers) {
    if (!ENGAGEMENT_CAPABLE.has(r.key)) continue;
    if (r.status === "ok" && r.cut) return null; // a lower bound has no rate
    // an engagement channel that failed, or shared only one of the two figures, makes the rate partial: no rate
    if (r.status === "error" || (r.status === "ok" && (r.engagements == null) !== (r.views == null))) return null;
    if (r.status !== "ok" || r.engagements == null || r.views == null) continue;
    any = true;
    e += r.engagements;
    v += r.views;
  }
  return any && v > 0 ? Math.round((e / v) * 1000) / 10 : null;
}

/** The Engagements figure on Results: the same partial rule as Views over the channels that report engagements. */
export function contentEngagements(numbers: readonly ChannelNumbers[], opts: { compare: boolean; channelName: (k: ContentChannelKey) => string }): PartialFigure {
  return partialFigure(numbers, (r) => r.engagements, (r) => r.prevEngagements, ENGAGEMENT_CAPABLE, { ...opts, what: "engagements" });
}

/** The channel summary counts as failed only when it has nothing to show: a failed background refresh that kept its data is not a failure. */
export const summaryDown = (s: { isError: boolean; data?: unknown }): boolean => s.isError && !s.data;
