import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { firstUnavailableReason, ENGAGEMENT_CAPABLE, shortReason, completeWindow, engagementRateOf, contentEngagements, contentViews, sumPair, summaryDown, type ChannelNumbers } from "@/hooks/use-content-numbers";
import { TIKTOK_VIDEO_LIST_MAX, videosMayBeCut } from "@/lib/content-console";
import { canReportViews, homeChannelWindow } from "@/hooks/use-content-views";
import { homeLoading, postVisits, postVisitsPrior, setupPlace, onlyPending, resultsHref, summaryStatus, canIgnore, greeting, lateWords, outstandingSteps, quickActions, selectTiles, setupPlacement, sparkPoints, spanWords, tilesWithData, LATER_WORD, formatDayRange, windowQueryOf } from "./home-v2";
import type { HomeSetupWire } from "./api/do-next";
import type { HomeTilesWire } from "./api/console-home";

const NOW = new Date("2026-12-17T10:00:00Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString();
const ahead = (ms: number) => new Date(NOW.getTime() + ms).toISOString();
const H = 3_600_000;

describe("lateWords words past a deadline", () => {
  it("only an access end reads as ended; an unlabelled deadline reads as overdue", () => {
    const past = new Date(NOW.getTime() - H).toISOString();
    expect(lateWords({ since: null, due: past, dueLabel: "Access ends", cls: "c" }, NOW)).toBe("Access has ended");
    expect(lateWords({ since: null, due: past, cls: "c" }, NOW)).toBe("Overdue");
    expect(lateWords({ since: null, due: past, dueLabel: "Expires", cls: "a" }, NOW)).toBe("Expired");
  });
});

describe("lateWords", () => {
  it("says how long a deadline is away, in hours and minutes inside a day", () => {
    expect(lateWords({ since: null, due: ahead(2 * H + 10 * 60_000), dueLabel: "Reply by", cls: "c" }, NOW)).toBe("Reply in 2h 10m");
    expect(lateWords({ since: null, due: ahead(38 * 60_000), dueLabel: "Reply by", cls: "c" }, NOW)).toBe("Reply in 38 min");
  });
  it("names the day for a deadline further away, and never guesses when there is no time", () => {
    expect(lateWords({ since: null, due: ahead(50 * H), dueLabel: "Expires", cls: "a" }, NOW, "en-GB")).toMatch(/^Expires \w{3}, /);
    expect(lateWords({ since: null, due: null, cls: "a" }, NOW)).toBeNull();
  });
  it("says a missed deadline plainly", () => {
    expect(lateWords({ since: null, due: ago(H), dueLabel: "Expires", cls: "a" }, NOW)).toBe("Expired");
  });
  it("uses the wait when there is no deadline", () => {
    expect(lateWords({ since: ago(4 * H), due: null, cls: "c" }, NOW)).toBe("Waiting 4 hours");
    expect(lateWords({ since: ago(26 * H), due: null, cls: "c" }, NOW)).toBe("Waiting 1 day");
  });
  it("spans are short", () => expect(spanWords(30_000)).toBe("1 min"));
});

describe("Do later and Ignore by class", () => {
  it("never offers Ignore for a person waiting or something broken", () => {
    expect(canIgnore("c")).toBe(false);
    expect(canIgnore("a")).toBe(true);
    expect(canIgnore("s")).toBe(true);
    expect(LATER_WORD).toMatchObject({ c: "in 2 hours", a: "tomorrow", s: "in 7 days" });
  });
});

const part = (v: number | null) => ({ now: v === null ? null : { valueMinor: v, orders: 3 }, prev: v === null ? null : { valueMinor: v / 2, orders: 2 }, reason: v === null ? "No store" : null, prevReason: null });
const tiles = (o: Partial<HomeTilesWire> = {}): HomeTilesWire => ({
  windowDays: 28,
  window: { from: "", to: "" },
  prior: { from: "", to: "" },
  currency: "INR",
  sales: { store: part(642000), ads: { ...part(null), decidedThrough: "" }, posts: part(null) },
  leads: { now: 17, prev: 10 },
  orders: { now: 418, prev: 377 },
  avgOrderMinor: { now: 153600, prev: 149300 },
  series: { sales: [1, 2, 3], orders: [1, 2, 3], leads: [1, 0, 2] },
  generatedAt: "",
  ...o,
});
const base = { tilesFailed: false, gaFailed: false, compare: true, days: 30, ga: { connected: true, sessions: 9860, prevSessions: 8883, windowDays: 30 } };

describe("site visits tile", () => {
  const visits = (o: Parameters<typeof selectTiles>[0]) => selectTiles(o).find((t) => t.key === "visits");
  it("shows Google Analytics' change only when it covers the page's days; otherwise its own period and no change", () => {
    expect(visits(base as never)).toMatchObject({ value: "9,860", delta: expect.anything(), from: "from 8,883" });
    const other = visits({ ...base, ga: { ...base.ga, windowDays: 7, period: "last 7 days" } } as never)!;
    expect(other.delta).toBeUndefined();
    expect(other.from).toBe("Google Analytics · last 7 days");
  });
  it("a connected Google Analytics with no visits figure says so instead of dropping the tile", () => {
    expect(visits({ ...base, ga: { connected: true, sessions: null, prevSessions: null } } as never)).toMatchObject({ value: null, na: "No visits reported yet" });
  });
});

describe("setup, summary and post visits", () => {
  const setup = { steps: [{ key: "accounts", done: false, relevant: true }], doneCount: 0, relevantCount: 1, accountsConnected: false } as never;
  it("Setup stays hidden until the numbers settle", () => {
    expect(setupPlace(false, setup, 0)).toBe("hidden");
    expect(setupPlace(true, setup, 0)).toBe("top");
  });
  it("a work-log answer that is not the summary shape is an error, not an empty list", () => {
    expect(summaryStatus("ok", false)).toBe("error");
    expect(summaryStatus("ok", true)).toBe("ok");
    expect(summaryStatus("loading", false)).toBe("loading");
  });
  it("visits from posts are the Organic Social sessions; a reason only when not connected or unread", () => {
    expect(postVisits({ connected: true, channels: [{ channel: "Organic Social", sessions: 120 }, { channel: "Direct", sessions: 900 }] }, false)).toEqual({ value: 120 });
    expect(postVisits({ connected: true, channels: [{ channel: "Direct", sessions: 900 }] }, false)).toEqual({ value: 0 });
    expect(postVisits({ connected: false }, false)).toHaveProperty("na");
    expect(postVisits(undefined, true)).toHaveProperty("na");
  });
  it("the visits change figure compares Organic Social with the window before; a missing earlier figure is null, never zero", () => {
    const channels = [{ channel: "Organic Social", sessions: 90 }, { channel: "Direct", sessions: 900 }];
    expect(postVisitsPrior({ compare: { available: true, channelsAvailable: true, channels } })).toBe(90);
    // the earlier list exists but has no Organic Social: no earlier figure, not 0
    expect(postVisitsPrior({ compare: { available: true, channelsAvailable: true, channels: [{ channel: "Direct", sessions: 5 }] } })).toBeNull();
    expect(postVisitsPrior({ compare: { available: true, channelsAvailable: false, channels: [] } })).toBeNull();
    expect(postVisitsPrior({ compare: { available: true, channels } })).toBeNull();
    expect(postVisitsPrior({ compare: { available: false } })).toBeNull();
    expect(postVisitsPrior({})).toBeNull();
    expect(postVisitsPrior(undefined)).toBeNull();
  });
});

describe("selectTiles", () => {
  it("gives a store business sales, orders, average order, visits and leads", () => {
    const m = selectTiles({ ...base, tiles: tiles() });
    expect(m.map((t) => t.key)).toEqual(["sales", "orders", "avg", "visits", "leads"]);
    expect(m[0]!.series).toEqual([1, 2, 3]);
    expect(m[4]!.label).toBe("Leads");
  });
  const noStore = { currency: null, orders: undefined, avgOrderMinor: undefined } as const;
  // the dev case 2026-12-18: Facebook 14, Instagram 4, LinkedIn 0; the api's per-post measurement has nothing (and once had 261,037)
  const channel = (key: ChannelNumbers["key"], views: number | null, prevViews: number | null): ChannelNumbers => ({ key, status: "ok", views, prevViews, engagements: null, prevEngagements: null, followers: null });
  const devNumbers = [channel("facebook", 14, 10), channel("instagram", 4, 5), channel("linkedin", 0, 0)];
  const names = (k: string) => k;
  it("calls leads Leads (never Enquiries) and offers post views when there is no store", () => {
    const views = contentViews(devNumbers, { summaryFailed: false, connectedKnown: true, compare: true, channelName: names });
    const m = selectTiles({ ...base, tiles: tiles(noStore), views });
    expect(m.map((t) => [t.key, t.label])).toEqual([["visits", "Site visits"], ["leads", "Leads"], ["views", "Post views"]]);
  });
  it("Home's Post views is the headline figure Results and Content home show, not the per-post sum", () => {
    // what Results and Content home compute for the tile: sumPair over the channel numbers
    const headline = sumPair(devNumbers, (r) => r.views, (r) => r.prevViews);
    expect(headline.now).toBe(18);
    const views = contentViews(devNumbers, { summaryFailed: false, connectedKnown: true, compare: true, channelName: names });
    expect([views.now, views.prev]).toEqual([headline.now, headline.prev]);
    // the api still sends a per-post sum (261,037 before, nothing now): it must not reach the tile
    const stale = { now: 261037, prev: 1, series: [1, 2, 3], measuredPosts: 9, cut: false, reason: null };
    const tile = selectTiles({ ...base, tiles: tiles({ ...noStore, postViews: stale }), views }).find((t) => t.key === "views")!;
    expect(tile.value).toBe("18");
    expect(tile.from).toBe("from 15");
    expect(tile.series).toBeUndefined();
    expect(tile.href).toBe("/dashboard/content/results");
    // and with only the per-post sum and no channel figure, there is no number from it
    const none = selectTiles({ ...base, tiles: tiles({ ...noStore, postViews: stale }) }).find((t) => t.key === "views");
    expect(none).toBeUndefined();
  });
  it("neither the greeting, Setup nor the Performance block wait for the views reads; only the Post views tile shows a placeholder", () => {
    expect(homeLoading({ tilesPending: false, gaPending: false, viewsUnresolved: false })).toEqual({ settled: true, performanceLoading: false });
    expect(homeLoading({ tilesPending: true, gaPending: false, viewsUnresolved: false }).settled).toBe(false);
    const loading = { state: "loading" as const, now: null, prev: null, na: null };
    const m = selectTiles({ ...base, tiles: tiles(noStore), views: loading });
    const pv = m.find((x) => x.key === "views")!;
    expect(pv).toMatchObject({ pending: true, value: null });
    // the other tiles are already there; Setup never counts the views tile (it never moves for it)
    expect(m.map((x) => x.key)).toEqual(["visits", "leads", "views"]);
    const after = selectTiles({ ...base, tiles: tiles(noStore), views: contentViews(devNumbers, { summaryFailed: false, connectedKnown: true, compare: true, channelName: names }) });
    // Setup never counts the views tile, so it does not move when the tile arrives
    const sans = (t: ReturnType<typeof selectTiles>) => tilesWithData(t.filter((x) => x.key !== "views"));
    expect(sans(after)).toBe(sans(m));
  });
  it("a failed channel next to a reporting one is left out of both windows: a note, and the change over the channels that reported both, on every page that uses the figure", () => {
    const rows = [channel("instagram", 4, 5), { ...channel("facebook", null, null), status: "error" as const }];
    const v = contentViews(rows, { summaryFailed: false, connectedKnown: true, compare: true, channelName: (k) => (k === "facebook" ? "Facebook" : k) });
    expect(v).toMatchObject({ state: "ok", now: 4, prev: 5, note: "Without Facebook (couldn't read it)" });
    const m = selectTiles({ ...base, tiles: tiles(noStore), views: v }).find((x) => x.key === "views")!;
    expect(m.value).toBe("4");
    expect(m.note).toBe("Without Facebook (couldn't read it) · impressions, up to yesterday");
    expect(m.from).toBe("from 5");
  });
  it("a failed newsletter does not make the views partial; two failed channels are listed with one join", () => {
    const rows = [channel("facebook", 14, 10), channel("instagram", 4, 5), { ...channel("beehiiv", null, null), status: "error" as const }];
    expect(contentViews(rows, { summaryFailed: false, connectedKnown: true, compare: true, channelName: names })).toMatchObject({ state: "ok", now: 18, prev: 15, note: null });
    const two = [channel("linkedin", 3, 2), { ...channel("facebook", null, null), status: "error" as const }, { ...channel("x", null, null), status: "error" as const }];
    expect(contentViews(two, { summaryFailed: false, connectedKnown: true, compare: true, channelName: (k) => (k === "x" ? "X" : "Facebook") }).note).toBe("Without Facebook and X (couldn't read them)");
    const none = [{ ...channel("facebook", null, null), status: "error" as const }, { ...channel("x", null, null), status: "error" as const }];
    expect(contentViews(none, { summaryFailed: false, connectedKnown: true, compare: true, channelName: (k) => (k === "x" ? "X" : "Facebook") }).na).toBe("Couldn't read views from Facebook and X");
  });
  it("a failed background refresh that kept its data is not a failed summary", () => {
    expect(summaryDown({ isError: true, data: { channels: [] } })).toBe(false);
    expect(summaryDown({ isError: true, data: undefined })).toBe(true);
    expect(summaryDown({ isError: false, data: undefined })).toBe(false);
  });
  it("a failed summary is an error message, never 'still loading'", () => {
    expect(contentViews([], { summaryFailed: true, connectedKnown: false, compare: true, channelName: names })).toMatchObject({ state: "na", na: "Couldn't read which channels are connected" });
  });
  it("sumPair compares only when every counted channel reported both windows (engagements too)", () => {
    const rows = [{ ...channel("facebook", 1, 1), engagements: 10, prevEngagements: 8 }, { ...channel("instagram", 1, 1), engagements: 5, prevEngagements: null }];
    expect(sumPair(rows, (r) => r.engagements, (r) => r.prevEngagements)).toEqual({ now: 15, prev: null });
    expect(sumPair(rows.slice(0, 1), (r) => r.engagements, (r) => r.prevEngagements)).toEqual({ now: 10, prev: 8 });
  });
  it("Home asks the channels about the same days as its tiles: the last N days ending today", () => {
    const now = new Date("2026-12-18T15:00:00Z");
    const c = homeChannelWindow(28, true, now);
    expect([c.from, c.to, c.days, c.prevFrom, c.prevTo]).toEqual(["2026-11-21", "2026-12-18", 28, "2026-10-24", "2026-11-20"]);
    expect(homeChannelWindow(7, false, now)).toMatchObject({ from: "2026-12-12", to: "2026-12-18", prevFrom: null });
    expect(homeChannelWindow(400, true, now).days).toBe(90);
  });
  it("Engagements: a failed engagement channel gives a note and no comparison; a missing earlier figure is named, not silently dropped", () => {
    const withEng = (key: ChannelNumbers["key"], e: number | null, pe: number | null): ChannelNumbers => ({ ...channel(key, 1, 1), engagements: e, prevEngagements: pe });
    const opts = { compare: true, channelName: (k: string) => (k === "facebook" ? "Facebook" : "Instagram") };
    const partial = contentEngagements([withEng("instagram", 5, 4), { ...withEng("facebook", null, null), status: "error" as const }], opts);
    expect(partial).toEqual({ now: 5, prev: 4, note: "Without Facebook (couldn't read it)", atLeast: false });
    const noEarlier = contentEngagements([withEng("instagram", 5, 4), withEng("facebook", 3, null)], opts);
    expect(noEarlier).toEqual({ now: 8, prev: null, note: "No comparison: Facebook has no earlier figure", atLeast: false });
    expect(contentEngagements([withEng("instagram", 5, 4), withEng("facebook", 3, null)], { ...opts, compare: false }).note).toBeNull();
    expect(contentEngagements([withEng("instagram", 5, 4), withEng("facebook", 3, 2)], opts)).toEqual({ now: 8, prev: 6, note: null, atLeast: false });
  });
  it("every channel is read over the same complete days: the window ends yesterday and the previous one is shortened to the same length", () => {
    const w = { window: "30d", compare: true, from: "2026-11-21", to: "2026-12-18", prevFrom: "2026-10-24", prevTo: "2026-11-20", label: "", compareLabel: "", days: 28 } as const;
    const m = completeWindow(w, "2026-12-17");
    const len = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000) + 1;
    expect([m.from, m.to, m.prevFrom, m.prevTo, m.days]).toEqual(["2026-11-21", "2026-12-17", "2026-10-25", "2026-11-20", 27]);
    expect(len(m.from, m.to)).toBe(len(m.prevFrom!, m.prevTo!));
    // a window that ends before today is not cut
    expect(completeWindow({ ...w, to: "2026-12-10", from: "2026-11-13", prevFrom: "2026-10-16", prevTo: "2026-11-12" }, "2026-12-17")).toMatchObject({ prevFrom: "2026-10-16", prevTo: "2026-11-12", days: 28, empty: false });
  });
  it("Post views: nothing pending without a connected channel that can report views; a lone pending tile keeps the block a skeleton, not 'empty'", () => {
    expect(canReportViews(null)).toBe(false);
    expect(canReportViews(new Set(["threads", "beehiiv"] as const))).toBe(false);
    expect(canReportViews(new Set(["beehiiv", "facebook"] as const))).toBe(true);
    const pending = selectTiles({ ...base, tiles: undefined, tilesFailed: false, ga: null, views: { state: "loading", now: null, prev: null, na: null } });
    expect(onlyPending(pending)).toBe(false); // no tiles data at all: nothing drawn
    const only = [{ key: "views", label: "Post views", href: "/x", value: null, pending: true }];
    expect(onlyPending(only)).toBe(true);
    expect(onlyPending([...only, { key: "leads", label: "Leads", href: "/y", value: "3" }])).toBe(false);
  });
  it("the Post views tile opens Results for the window Home shows", () => {
    expect(resultsHref(30, true)).toBe("/dashboard/content/results");
    expect(resultsHref(7, true)).toBe("/dashboard/content/results?window=7d");
    expect(resultsHref(90, false)).toBe("/dashboard/content/results?window=90d&compare=off");
    expect(resultsHref(14, true, new Date("2026-12-18T10:00:00Z"))).toBe("/dashboard/content/results?window=custom&from=2026-12-05&to=2026-12-18");
    // FIGS review: the days are the business zone's, not UTC: 00:30 on 19 Dec in Kolkata is still 18 Dec 19:00 UTC
    expect(resultsHref(14, true, new Date("2026-12-18T19:00:00Z"), "Asia/Kolkata")).toBe("/dashboard/content/results?window=custom&from=2026-12-06&to=2026-12-19");
    const v = contentViews(devNumbers, { summaryFailed: false, connectedKnown: true, compare: true, channelName: names });
    expect(selectTiles({ ...base, days: 7, tiles: tiles(noStore), views: v }).find((x) => x.key === "views")!.href).toBe("/dashboard/content/results?window=7d");
  });
  it("engagement rate divides by the views of the channels that reported engagements only", () => {
    const rows: ChannelNumbers[] = [
      { ...channel("instagram", 100, 0), engagements: 10 },
      { ...channel("x", 900, 0), engagements: null },
      { ...channel("tiktok", 1000, 0), engagements: null },
    ];
    expect(engagementRateOf(rows)).toBe(10);
    expect(engagementRateOf([channel("x", 5, 0)])).toBeNull();
  });
  it("the engagement rate hides only for a partial engagement channel, not for a missing comparison or another channel's note", () => {
    const ok = (key: ChannelNumbers["key"], v: number | null, e: number | null): ChannelNumbers => ({ ...channel(key, v, 0), engagements: e });
    expect(engagementRateOf([ok("instagram", 100, 10), { ...channel("x", null, null), status: "error" as const }])).toBe(10);
    expect(engagementRateOf([ok("instagram", 100, 10), { ...ok("facebook", null, null), status: "error" as const }])).toBeNull();
    expect(engagementRateOf([ok("instagram", 100, 10), ok("facebook", 50, null)])).toBeNull();
  });
  it("a channel that was read but shared no figure is named, for views and for engagements", () => {
    const opts = { compare: true, channelName: (k: string) => (k === "instagram" ? "Instagram" : "Facebook") };
    const v = contentViews([channel("facebook", 14, 10), channel("instagram", null, null)], { summaryFailed: false, connectedKnown: true, ...opts });
    expect(v).toMatchObject({ state: "ok", now: 14, prev: 10, note: "Without Instagram (no views shared)" });
    const e = contentEngagements([{ ...channel("facebook", 1, 1), engagements: 7, prevEngagements: 6 }, { ...channel("instagram", 1, 1), engagements: null, prevEngagements: null }], opts);
    expect(e).toEqual({ now: 7, prev: 6, note: "Without Instagram (no engagements shared)", atLeast: false });
  });
  it("a window with no complete day gives every channel one reason, not a silent drop", () => {
    const base1 = { window: "7d", compare: true, label: "", compareLabel: "", days: 1 } as const;
    expect(completeWindow({ ...base1, from: "2026-12-18", to: "2026-12-18", prevFrom: "2026-12-17", prevTo: "2026-12-17" }, "2026-12-17")).toMatchObject({ empty: true, prevFrom: null });
    expect(completeWindow({ ...base1, from: "2026-12-20", to: "2026-12-22", prevFrom: "2026-12-17", prevTo: "2026-12-19", days: 3 }, "2026-12-17").empty).toBe(true);
    expect(completeWindow({ ...base1, from: "2026-12-17", to: "2026-12-17", prevFrom: "2026-12-16", prevTo: "2026-12-16" }, "2026-12-17")).toMatchObject({ empty: false, from: "2026-12-17", to: "2026-12-17", prevFrom: "2026-12-16" });
    const naRows: ChannelNumbers[] = [{ ...channel("facebook", null, null), status: "na", reason: "No complete day yet" }, { ...channel("linkedin", null, null), status: "na", reason: "No complete day yet" }];
    expect(contentViews(naRows, { summaryFailed: false, connectedKnown: true, compare: true, channelName: names }).na).toBe("No complete day yet");
  });
  it("the compare label is added to the Post views note only when a change is drawn", () => {
    const v = (prev: number | null) => selectTiles({ ...base, tiles: tiles(noStore), views: { state: "ok", now: 18, prev, na: null, note: null, atLeast: false, channels: ["x"] }, viewsCompareLabel: "vs prior 28 days" }).find((x) => x.key === "views")!;
    expect(v(15).note).toBe("Impressions, up to yesterday · the latest 2 days may still read low (X reports late) · vs prior 28 days");
    expect(v(null).note).toBe("Impressions, up to yesterday · the latest 2 days may still read low (X reports late)");
  });
  it("a missing channel keeps the change over the others; a counted channel with no earlier figure, or a cut window, still has none", () => {
    const o = { summaryFailed: false, connectedKnown: true, compare: true, channelName: (k: string) => (k === "x" ? "X" : k === "facebook" ? "Facebook" : "Instagram") };
    const xMissing = { ...channel("x", null, null), status: "na" as const, reason: "X shares numbers once a post has run a day." };
    expect(contentViews([channel("facebook", 14, 10), channel("instagram", 4, 5), xMissing], o)).toMatchObject({ now: 18, prev: 15, atLeast: false });
    expect(contentViews([channel("facebook", 14, null), { ...channel("instagram", null, null), status: "error" as const }], o)).toMatchObject({ now: 14, prev: null, note: "Without Instagram (couldn't read it); no comparison: Facebook has no earlier figure" });
    expect(contentViews([{ ...channel("facebook", 14, 10), cut: true }, { ...channel("instagram", null, null), status: "error" as const }], o)).toMatchObject({ atLeast: true, prev: null });
  });
  it("a connected channel that cannot give a figure is named with its reason; when every channel cannot, the first reason shows", () => {
    const naRow = (key: ChannelNumbers["key"], reason: string, quiet = false): ChannelNumbers => ({ ...channel(key, null, null), status: "na", reason, ...(quiet ? { quiet: true } : {}) });
    const o = { summaryFailed: false, connectedKnown: true, compare: true, channelName: (k: string) => (k === "instagram" ? "Instagram" : k === "x" ? "X" : "Facebook") };
    expect(contentViews([channel("facebook", 14, 10), naRow("instagram", "No Instagram account is linked.")], o)).toMatchObject({ now: 14, prev: 10, note: "Without Instagram (no account linked)" });
    // not connected and "no X posts" are not missing figures
    expect(contentViews([channel("facebook", 14, 10), naRow("instagram", "Not connected."), naRow("x", "No X posts were published in this window.", true)], o)).toMatchObject({ now: 14, prev: 10, note: null });
    expect(contentViews([naRow("instagram", "No Instagram account is linked."), naRow("x", "X has not shared views for these posts yet.")], o)).toMatchObject({ state: "na", na: "No Instagram account is linked." });
  });
  it("a LinkedIn feed or a TikTok list that does not reach back to the previous window gives no comparison", () => {
    // TikTok lists at most TIKTOK_VIDEO_LIST_MAX videos: only a FULL list can be cut
    const sec = (d: string, i = 0) => Date.parse(`${d}T00:00:00Z`) / 1000 + i;
    const full = (oldest: string) => [...Array.from({ length: TIKTOK_VIDEO_LIST_MAX - 1 }, (_, i) => sec("2026-12-10", i)), sec(oldest)];
    expect(videosMayBeCut(full("2026-11-25"), "2026-10-24")).toBe(true);
    expect(videosMayBeCut(full("2026-10-01"), "2026-10-24")).toBe(false);
    // the oldest video dated exactly on the window start may have earlier neighbours: cut
    expect(videosMayBeCut(full("2026-10-24"), "2026-10-24")).toBe(true);
    // a short list is complete: it still compares (its earlier figure is 0)
    expect(videosMayBeCut([sec("2026-12-10"), sec("2026-11-25")], "2026-10-24")).toBe(false);
    expect(videosMayBeCut([], "2026-10-24")).toBe(false);
    // a full list whose times are all unknown may be cut, unless TikTok says there is no more
    expect(videosMayBeCut(Array.from({ length: TIKTOK_VIDEO_LIST_MAX }, () => null), "2026-10-24")).toBe(true);
    expect(videosMayBeCut(Array.from({ length: TIKTOK_VIDEO_LIST_MAX }, () => null), "2026-10-24", false)).toBe(false);
    // TikTok says there is more but no post time is known: may be cut
    expect(videosMayBeCut([], "2026-10-24", true)).toBe(true);
    expect(videosMayBeCut([null, undefined], "2026-10-24", true)).toBe(true);
    // the api's own answer wins over the page size
    expect(videosMayBeCut([sec("2026-12-10"), sec("2026-11-25")], "2026-10-24", true)).toBe(true);
    expect(videosMayBeCut(full("2026-11-25"), "2026-10-24", false)).toBe(false);
    // with no previous figure the change is named, not drawn
    expect(contentViews([channel("tiktok", 40, null), channel("facebook", 14, 10)], { summaryFailed: false, connectedKnown: true, compare: true, channelName: (k) => (k === "tiktok" ? "TikTok" : "Facebook") })).toMatchObject({ now: 54, prev: null, note: "No comparison: TikTok has no earlier figure" });
  });
  it("short lower-case reasons, and the Engagements tile says the first real reason", () => {
    expect(shortReason("No Instagram account is linked.", "views")).toBe("no account linked");
    expect(shortReason("X has not shared views for these posts yet.", "views")).toBe("views not shared yet");
    expect(shortReason("No complete day yet", "views")).toBe("no complete day yet");
    expect(shortReason("No Facebook Page is linked.", "views")).toBe("no Page linked");
    // "LinkedIn" alone is not a missing link
    expect(shortReason("LinkedIn has not shared views for these posts yet.", "views")).toBe("views not shared yet");
    expect(shortReason("Couldn't read LinkedIn posts.", "views")).toBe("couldn't read LinkedIn posts");
    const rows: ChannelNumbers[] = [{ ...channel("facebook", null, null), status: "na", reason: "Not connected." }, { ...channel("instagram", null, null), status: "na", reason: "No Instagram account is linked." }];
    expect(firstUnavailableReason(rows, ENGAGEMENT_CAPABLE)).toBe("No Instagram account is linked.");
    expect(firstUnavailableReason([rows[0]!], ENGAGEMENT_CAPABLE)).toBeNull();
  });
  it("compare label says the real length of a cut window; the Post views tile says it runs to yesterday with that real length", () => {
    const w = { window: "30d", compare: true, from: "2026-11-21", to: "2026-12-18", prevFrom: "2026-10-24", prevTo: "2026-11-20", label: "", compareLabel: "vs prior 28 days", days: 28 } as const;
    expect(completeWindow(w, "2026-12-17").compareLabel).toBe("vs prior 27 days");
    expect(completeWindow({ ...w, compare: false }, "2026-12-17").compareLabel).toBe("");
    const m = selectTiles({ ...base, tiles: tiles(noStore), views: contentViews(devNumbers, { summaryFailed: false, connectedKnown: true, compare: true, channelName: names }) });
    expect(m.find((x) => x.key === "views")!.note).toBe("Impressions, up to yesterday");
    const labelled = selectTiles({ ...base, viewsCompareLabel: "vs prior 27 days", tiles: tiles(noStore), views: contentViews(devNumbers, { summaryFailed: false, connectedKnown: true, compare: true, channelName: names }) });
    expect(labelled.find((x) => x.key === "views")!.note).toBe("Impressions, up to yesterday · vs prior 27 days");
    expect(resultsHref(500, true)).toBe("/dashboard/content/results?window=90d");
  });
  it("a cut channel list gives a lower bound with '+', no change, and its own note (not 'no earlier figure')", () => {
    const o = { summaryFailed: false, connectedKnown: true, compare: true, channelName: (k: string) => (k === "linkedin" ? "LinkedIn" : "Facebook") };
    const v = contentViews([{ ...channel("linkedin", 3200, null), cut: true }, channel("facebook", 14, 10)], o);
    expect(v).toMatchObject({ state: "ok", now: 3214, prev: null, atLeast: true, note: "Newest posts only on LinkedIn" });
    const tile = selectTiles({ ...base, tiles: tiles(noStore), views: v }).find((x) => x.key === "views")!;
    expect(tile.value).toBe("3,214+");
    expect(tile.from).toBeUndefined();
    expect(contentViews([channel("linkedin", 3200, 3000), channel("facebook", 14, 10)], o)).toMatchObject({ atLeast: false, prev: 3010 });
    expect(engagementRateOf([{ ...channel("linkedin", 100, 0), engagements: 5, cut: true }])).toBeNull();
  });
  it("a cut channel is named in the note even when another channel is missing", () => {
    const o = { summaryFailed: false, connectedKnown: true, compare: true, channelName: (k: string) => (k === "linkedin" ? "LinkedIn" : "Instagram") };
    const v = contentViews([{ ...channel("linkedin", 3200, null), cut: true }, channel("instagram", null, null)], o);
    expect(v).toMatchObject({ now: 3200, atLeast: true, note: "Without Instagram (no views shared); newest posts only on LinkedIn" });
  });
  it("a cut previous list is worded as not all read; a real null keeps 'no earlier figure'", () => {
    const o = { summaryFailed: false, connectedKnown: true, compare: true, channelName: (k: string) => (k === "linkedin" ? "LinkedIn" : k === "tiktok" ? "TikTok" : "Facebook") };
    const v = contentViews([{ ...channel("linkedin", 30, null), prevCut: true }, channel("facebook", 14, null)], o);
    expect(v.note).toBe("No comparison: earlier LinkedIn posts not all read; Facebook has no earlier figure");
    expect(contentViews([channel("facebook", 14, null)], o).note).toBe("No comparison: Facebook has no earlier figure");
  });
  it("a window without a day count still says its length", () => {
    const w = { window: "custom", compare: true, from: "2026-12-01", to: "2026-12-10", prevFrom: "2026-11-21", prevTo: "2026-11-30", label: "", compareLabel: "", days: Number.NaN } as const;
    expect(completeWindow(w, "2026-12-17")).toMatchObject({ days: 10, compareLabel: "vs prior 10 days" });
  });
  it("only quiet rows left: the first quiet reason is the na reason", () => {
    const q: ChannelNumbers = { ...channel("x", null, null), status: "na", reason: "No X posts were published in this window.", quiet: true };
    expect(firstUnavailableReason([q], ENGAGEMENT_CAPABLE)).toBeNull();
    expect(firstUnavailableReason([q], new Set(["x"] as const))).toBe("No X posts were published in this window.");
  });
  it("Home's row waits until it is known whether a Post views tile exists, but the greeting does not", () => {
    expect(homeLoading({ tilesPending: false, gaPending: false, viewsUnresolved: true })).toEqual({ settled: true, performanceLoading: true });
    expect(homeLoading({ tilesPending: false, gaPending: false, viewsUnresolved: false })).toEqual({ settled: true, performanceLoading: false });
  });
  it("Views name the channel with no earlier figure", () => {
    const v = contentViews([channel("facebook", 14, null), channel("instagram", 4, 5)], { summaryFailed: false, connectedKnown: true, compare: true, channelName: (k) => (k === "facebook" ? "Facebook" : "Instagram") });
    expect(v).toMatchObject({ now: 18, prev: null, note: "No comparison: Facebook has no earlier figure" });
  });
  it("Home never reads the api's per-post postViews sum", () => {
    const src = readFileSync(join(__dirname, "home-v2.ts"), "utf8");
    expect(src).not.toMatch(/\.postViews|postViews\s*[:?]/);
  });
  it("shows no 'from' when the previous window was not read for the same channels", () => {
    const rows = [channel("facebook", 14, null), channel("instagram", 4, 5)];
    const t = selectTiles({ ...base, tiles: tiles(noStore), views: contentViews(rows, { summaryFailed: false, connectedKnown: true, compare: true, channelName: names }) }).find((x) => x.key === "views")!;
    expect(t.value).toBe("18");
    expect(t.from).toBeUndefined();
    expect(t.delta).toBeUndefined();
    const lone = selectTiles({ ...base, tiles: tiles(noStore), views: contentViews([channel("facebook", 14, null)], { summaryFailed: false, connectedKnown: true, compare: true, channelName: names }) }).find((x) => x.key === "views")!;
    expect(lone.from).toBeUndefined();
    expect(lone.delta).toBeUndefined();
  });
  it("says 'No platform has shared views yet' only when the shared figure is null, and a failed read says so instead", () => {
    const quiet = [channel("facebook", null, null), channel("instagram", null, null)];
    const na = selectTiles({ ...base, tiles: tiles(noStore), views: contentViews(quiet, { summaryFailed: false, connectedKnown: true, compare: true, channelName: names }) }).find((x) => x.key === "views")!;
    expect(na.value).toBeNull();
    expect(na.na).toBe("No platform has shared views yet");
    const failed = [{ ...channel("facebook", null, null), status: "error" as const }, channel("instagram", null, null)];
    const bad = selectTiles({ ...base, tiles: tiles(noStore), views: contentViews(failed, { summaryFailed: false, connectedKnown: true, compare: true, channelName: names }) }).find((x) => x.key === "views")!;
    expect(bad.na).toBe("Couldn't read views from facebook");
    const loading = selectTiles({ ...base, tiles: tiles(noStore), views: contentViews([{ ...channel("facebook", null, null), status: "loading" }], { summaryFailed: false, connectedKnown: true, compare: true, channelName: names }) });
    expect(loading.find((x) => x.key === "views")).toMatchObject({ pending: true, value: null });
  });
  it("keeps a real zero as 0 and says it", () => {
    const m = selectTiles({ ...base, tiles: tiles({ leads: { now: 0, prev: 5 } }) });
    const l = m.find((t) => t.key === "leads")!;
    expect(l.value).toBe("0");
    expect(l.note).toContain("None in these 28 days");
  });
  it("says what to connect and never shows 0 for an unreadable number", () => {
    const m = selectTiles({ ...base, ga: { connected: false, sessions: null, prevSessions: null }, tiles: tiles({ sales: { store: part(null), ads: { ...part(null), decidedThrough: "" }, posts: part(null) } }) });
    expect(m.find((t) => t.key === "visits")).toMatchObject({ value: null, na: "Connect Google Analytics" });
    expect(m.find((t) => t.key === "sales")).toMatchObject({ value: null, na: "No store" });
  });
  it("a failed read is a failed tile, not a zero", () => {
    const m = selectTiles({ ...base, tiles: undefined, tilesFailed: true });
    expect(m[0]).toMatchObject({ value: null, na: "Couldn't load", note: "Trying again" });
  });
  it("has no tiles for a business with nothing connected and nothing counted", () => {
    expect(selectTiles({ ...base, ga: { connected: false, sessions: null, prevSessions: null }, tiles: tiles({ currency: null, leads: { now: 0, prev: 0 } }) })).toEqual([]);
  });
  it("counts only tiles with a real number", () => {
    expect(tilesWithData([{ key: "a", label: "", href: "", value: "1" }, { key: "b", label: "", href: "", value: null, na: "x" }])).toBe(1);
  });
});

const step = (key: HomeSetupWire["steps"][number]["key"], done: boolean | null, relevant = true) => ({ key, done, relevant });
const setup = (steps: HomeSetupWire["steps"], accountsConnected: boolean | null): HomeSetupWire => ({ steps, doneCount: steps.filter((s) => s.relevant && s.done).length, relevantCount: steps.filter((s) => s.relevant).length, accountsConnected, generatedAt: "" });

describe("setupPlacement", () => {
  const open = [step("store", false), step("accounts", false), step("leadform", false), step("limits", false), step("team", false)];
  it("sits under the greeting for a new business", () => expect(setupPlacement(setup(open, false), 0)).toBe("top"));
  it("stays on top until two numbers have data, even with an account connected", () => expect(setupPlacement(setup(open, true), 1)).toBe("top"));
  it("moves to the bottom once an account is connected and two numbers have data", () => expect(setupPlacement(setup(open, true), 2)).toBe("bottom"));
  it("is gone when every step that fits is done", () => expect(setupPlacement(setup(open.map((s) => ({ ...s, done: true })), true), 5)).toBe("hidden"));
  it("is hidden while unread; a step whose read failed is not a to-do, so with only those left the card is gone", () => {
    expect(setupPlacement(undefined, 5)).toBe("hidden");
    expect(setupPlacement(setup([step("store", null)], true), 5)).toBe("hidden");
    expect(setupPlacement(setup([step("store", null), step("accounts", false)], true), 5)).toBe("bottom");
    expect(outstandingSteps(setup([step("store", null), step("accounts", false)], true)).map((x) => x.key)).toEqual(["accounts"]);
  });
  it("never lists the store step for a business without a store", () => {
    const s = setup([step("store", false, false), step("accounts", false), step("team", true)], false);
    expect(outstandingSteps(s).map((x) => x.key)).toEqual(["accounts"]);
  });
});

describe("quick actions, greeting, trend", () => {
  it("starts as first steps, then follows the business", () => {
    expect(quickActions({ accountsConnected: false, storeConnected: false })[0]!.title).toBe("Write your first post");
    expect(quickActions({ accountsConnected: true, storeConnected: true })[2]!.title).toBe("Create an offer");
    expect(quickActions({ accountsConnected: true, storeConnected: true })[2]!.href).toBe("/dashboard/commerce/offers?tab=describe");
    expect(quickActions({ accountsConnected: true, storeConnected: false })[3]!.title).toBe("Add a lead form");
  });
  it("greets by the hour, and welcomes a new business", () => {
    expect(greeting({ firstName: "Tara", hour: 9, fresh: false })).toBe("Good morning, Tara");
    expect(greeting({ firstName: "Tara", hour: 9, fresh: true })).toBe("Welcome, Tara");
    expect(greeting({ firstName: null, hour: 20, fresh: false })).toBe("Good evening");
  });
  it("draws no line for fewer than two days", () => {
    expect(sparkPoints([3])).toBeNull();
    expect(sparkPoints([1, 3])!.split(" ")).toHaveLength(2);
  });
});

describe("FIGS: one definition per figure on Home", () => {
  const noStore = { currency: null, orders: undefined, avgOrderMinor: undefined } as const;
  it("prints the dates a tile covers, in the business's own days", () => {
    expect(formatDayRange("2026-12-01", "2026-12-30")).toBe("1–30 Dec");
    expect(formatDayRange("2026-11-24", "2026-12-23")).toBe("24 Nov – 23 Dec");
    expect(formatDayRange("2026-12-20", "2027-01-18")).toBe("20 Dec 2026 – 18 Jan 2027");
    expect(formatDayRange(undefined, "2026-12-30")).toBeUndefined();
  });
  it("a tile link carries the window Home shows; the 30-day default stays clean", () => {
    expect(windowQueryOf(30, true)).toBe("");
    expect(windowQueryOf(7, true)).toBe("?window=7d");
    expect(windowQueryOf(90, false)).toBe("?window=90d&compare=off");
  });
  it("Orders shows placed with the paid count beside it; Sales says paid only; Leads is never called Enquiries", () => {
    const t = tiles({ ordersPlaced: { now: 11, prev: 9 }, orders: { now: 3, prev: 2 }, days: { from: "2026-12-01", to: "2026-12-30" }, zone: "America/New_York" } as Partial<HomeTilesWire>);
    const m = selectTiles({ ...base, windowQuery: "?window=7d", tiles: t });
    const orders = m.find((x) => x.key === "orders")!;
    expect([orders.value, orders.note, orders.dates, orders.href]).toEqual(["11", "3 paid", "1–30 Dec", "/dashboard/commerce?window=7d"]);
    expect(m.find((x) => x.key === "sales")!.note).toBe("Paid orders only");
    expect(selectTiles({ ...base, tiles: tiles(noStore) }).find((x) => x.key === "leads")!.label).toBe("Leads");
  });
});

describe("FIGS round 1: windows, caveats and sparkline", () => {
  const ch = (key: ChannelNumbers["key"], views: number | null, prevViews: number | null): ChannelNumbers => ({ key, status: "ok", views, prevViews, engagements: null, prevEngagements: null, followers: null });
  const noStore = { currency: null, orders: undefined, avgOrderMinor: undefined } as const;
  const viewsNote = (nums: ChannelNumbers[]) => {
    const views = contentViews(nums, { summaryFailed: false, connectedKnown: true, compare: false, channelName: (k) => k });
    return selectTiles({ ...base, tiles: tiles(noStore), views }).find((t) => t.key === "views")!.note ?? "";
  };
  it("the 'X reports late' caveat is said only when X is one of the counted channels", () => {
    expect(viewsNote([ch("facebook", 14, 10), ch("x", 5, 4)])).toContain("X reports late");
    expect(viewsNote([ch("facebook", 14, 10), ch("instagram", 4, 5)])).not.toContain("X reports late");
  });
  it("the Orders tile drops the paid-orders sparkline when it shows the placed count", () => {
    const withPlaced = tiles();
    (withPlaced as { ordersPlaced?: unknown }).ordersPlaced = { now: 11, prev: 9 };
    expect(selectTiles({ ...base, tiles: withPlaced }).find((t) => t.key === "orders")!.series).toBeUndefined();
    const without = tiles();
    (without as { ordersPlaced?: unknown }).ordersPlaced = undefined;
    expect(selectTiles({ ...base, tiles: without }).find((t) => t.key === "orders")!.series).toBeDefined();
  });
  it("windowQueryOf carries a custom range as picked, and builds its own custom dates in the business zone", () => {
    expect(windowQueryOf(12, true, new Date("2026-12-05T20:00:00Z"), { custom: { from: "2026-11-20", to: "2026-12-01" } })).toBe("?window=custom&from=2026-11-20&to=2026-12-01");
    // 12 days not a preset: today in Kolkata is already 6 Dec at 20:00Z on the 5th
    expect(windowQueryOf(12, true, new Date("2026-12-05T20:00:00Z"), { zone: "Asia/Kolkata" })).toBe("?window=custom&from=2026-11-25&to=2026-12-06");
  });
});
