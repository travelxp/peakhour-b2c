import { describe, expect, it } from "vitest";
import type { ConsoleWindow } from "@/components/console/window";
import type { ChannelPageData, ChannelPost, PostFigures } from "@/lib/api/channel-page";
import {
  CHANNEL_VIEWS,
  boostHref,
  buildTiles,
  cellOf,
  columnsFor,
  engagementOf,
  newPostHref,
  orderPosts,
  outsideFailure,
  postMeta,
  postsFootnote,
  pillOf,
  reactionsOf,
  reuseHref,
  weeklyPoints,
} from "./channel-page-view";
import { connectedProviders, channelHealth } from "./channels-nav";

const fig = (o: Partial<PostFigures> = {}): PostFigures => ({ views: null, reach: null, saves: null, clicks: null, likes: null, comments: null, shares: null, ...o });
const post = (o: Partial<ChannelPost> = {}): ChannelPost => ({ id: "a", title: "T", text: "words", publishedAt: "2026-11-10T10:00:00Z", hasMedia: false, platformPostId: "1", measured: true, figures: fig({ views: 10 }), tag: null, boostWhy: null, sales: null, origin: "peakhour", ...o });
const W = { days: 28, compareLabel: "vs prior 28 days" } as ConsoleWindow;
const data = (o: Partial<ChannelPageData> = {}): ChannelPageData => ({
  channel: "facebook", window: { from: "2026-11-01", to: "2026-11-28" }, numbers: true, totals: { now: fig(), prev: null }, postCount: 0, measuredCount: 0, weekly: [], posts: [], totalPosts: 0, mayBeCut: false,
  sales: { now: { orders: 0, money: [] }, prev: null, everCredited: false }, followers: null, whatWorks: [], boostSupported: true, boostFailed: false, nextScheduled: null, outside: null, ...o,
});

describe("what each channel shows", () => {
  it("only what the api reads for it: no LinkedIn clicks, no Instagram followers or sales, no X followers, nothing for Threads", () => {
    expect(CHANNEL_VIEWS.linkedin.tiles).not.toContain("clicks");
    expect(CHANNEL_VIEWS.linkedin.cols).not.toContain("clicks");
    expect(CHANNEL_VIEWS.instagram.tiles).toEqual(["views", "reach", "saves", "likesComments"]);
    expect(CHANNEL_VIEWS.instagram.cols).not.toContain("sales");
    expect(CHANNEL_VIEWS.x.tiles).not.toContain("followers");
    expect(CHANNEL_VIEWS.threads.tiles).toEqual([]);
    expect(CHANNEL_VIEWS.facebook.tiles).toEqual(["followers", "views", "clicks", "reactions"]);
  });

  it("the Sales column is left out until an order was ever credited, and every column is left out on a channel with no numbers", () => {
    expect(columnsFor(CHANNEL_VIEWS.x, data({ channel: "x" }))).not.toContain("sales");
    expect(columnsFor(CHANNEL_VIEWS.x, data({ channel: "x", sales: { now: { orders: 0, money: [] }, prev: null, everCredited: true } }))).toContain("sales");
    expect(columnsFor(CHANNEL_VIEWS.threads, data({ channel: "threads", numbers: false }))).toEqual([]);
  });
});

describe("tiles", () => {
  it("a figure the channel did not give is the reason, never 0", () => {
    const t = buildTiles(CHANNEL_VIEWS.instagram, data({ channel: "instagram", totals: { now: fig({ views: 100 }), prev: null } }), W);
    expect(t.find((x) => x.key === "views")).toMatchObject({ value: "100" });
    expect(t.find((x) => x.key === "saves")?.value).toBeUndefined();
    expect(t.find((x) => x.key === "saves")?.na).toMatch(/has not shared this yet/);
  });
  it("a change is shown only with a window before, and the follower change only when it is not zero", () => {
    const withPrev = buildTiles(CHANNEL_VIEWS.facebook, data({ totals: { now: fig({ views: 120 }), prev: fig({ views: 100 }) }, followers: { latest: 500, change: 0 } }), W);
    expect(withPrev.find((x) => x.key === "views")?.delta).toMatchObject({ value: "20%", tone: "good" });
    expect(withPrev.find((x) => x.key === "followers")).toMatchObject({ value: "500", delta: undefined });
    const none = buildTiles(CHANNEL_VIEWS.facebook, data({ totals: { now: fig({ views: 120 }), prev: null } }), W);
    expect(none.find((x) => x.key === "views")?.delta).toBeUndefined();
  });
  it("Sales says nothing was ever credited, shows 0 only once something was", () => {
    expect(buildTiles(CHANNEL_VIEWS.linkedin, data({ channel: "linkedin" }), W).find((x) => x.key === "sales")?.na).toMatch(/no order has come/);
    const credited = buildTiles(CHANNEL_VIEWS.linkedin, data({ channel: "linkedin", sales: { now: { orders: 0, money: [] }, prev: null, everCredited: true } }), W).find((x) => x.key === "sales");
    expect(credited?.value).toBe("0");
  });
  it("Reactions add likes, comments and shares that were read, and is null when none was", () => {
    expect(reactionsOf(fig({ likes: 1, comments: 2, shares: 3 }))).toBe(6);
    expect(reactionsOf(fig({ likes: 1 }))).toBe(1);
    expect(reactionsOf(fig())).toBeNull();
  });
});

describe("posts", () => {
  it("a post whose results were not read shows a dash in every number column, a read 0 shows 0", () => {
    expect(cellOf("views", post({ measured: false, figures: fig() }))).toEqual({ text: "–", quiet: true });
    expect(cellOf("views", post({ figures: fig({ views: 0 }) }))).toEqual({ text: "0", quiet: false });
    expect(cellOf("saves", post({ figures: fig({ views: 5 }) }))).toEqual({ text: "–", quiet: true });
    expect(cellOf("sales", post({ sales: { orders: 2, money: [{ currency: "INR", amount: "1200.00" }] } })).text).toContain("2");
  });
  it("Best first puts read posts first, most engagement first; Newest is by date", () => {
    const a = post({ id: "a", figures: fig({ likes: 1 }), publishedAt: "2026-11-01T00:00:00Z" });
    const b = post({ id: "b", figures: fig({ likes: 9 }), publishedAt: "2026-11-02T00:00:00Z" });
    const c = post({ id: "c", measured: false, figures: fig(), publishedAt: "2026-11-30T00:00:00Z" });
    expect(orderPosts([a, c, b], "best").map((p) => p.id)).toEqual(["b", "a", "c"]);
    expect(orderPosts([a, c, b], "newest").map((p) => p.id)).toEqual(["c", "b", "a"]);
    expect(engagementOf(fig({ likes: 1, comments: 1, shares: 1, clicks: 1 }))).toBe(7);
  });
  it("the pills: boost, best (named for the window), below usual", () => {
    expect(pillOf("boost", 28)?.text).toBe("Worth a boost");
    expect(pillOf("best", 28)?.text).toBe("Best this month");
    expect(pillOf("best", 7)?.text).toBe("Best in this window");
    expect(pillOf("low", 28)?.text).toBe("Below usual");
    expect(pillOf(null, 28)).toBeNull();
  });
  it("the chart leaves out a week nobody read, instead of drawing 0", () => {
    expect(weeklyPoints(data({ weekly: [{ weekStart: "2026-11-02", views: 5, prior: null }, { weekStart: "2026-11-09", views: null, prior: 4 }, { weekStart: "2026-11-16", views: 0, prior: 4 }] }))).toEqual([
      { date: "2026-11-02", value: 5 },
      { date: "2026-11-16", value: 0, prior: 4 },
    ]);
  });
});

describe("links", () => {
  it("New post and Reuse open Create with the channel", () => {
    expect(newPostHref("x")).toBe("/dashboard/content/create?channel=x");
    const u = new URL(`https://x.test${reuseHref("linkedin", { text: "my words", title: "t" }, "LinkedIn")}`);
    expect(u.pathname).toBe("/dashboard/content/create");
    expect(u.searchParams.get("channel")).toBe("linkedin");
    expect(u.searchParams.get("text")).toBe("my words");
  });
  it("Boost: a Facebook or Instagram post goes to the boost flow with the post, any other channel to Growth's decisions", () => {
    expect(boostHref("facebook", { platformPostId: "123_456", title: "Hi" })).toContain("goal=boost_post&channel=meta&post=123_456");
    expect(boostHref("facebook", { platformPostId: "not a post id", title: "Hi" })).toBe("/dashboard/growth/decisions");
    expect(boostHref("linkedin", { platformPostId: "urn:li:share:1", title: "Hi" })).toBe("/dashboard/growth/decisions");
  });
});

describe("which channels are connected", () => {
  const rows = [
    { provider: "linkedin_content", connected: true, status: "active" },
    { provider: "x", connected: false, status: "needs_reauth" },
    { provider: "tiktok", connected: true, status: "active", availability: "coming_soon" },
    { provider: "threads", connected: false, status: "disconnected" },
  ];
  it("lists healthy and broken connections, not a missing one, and not a coming-soon provider", () => {
    expect([...connectedProviders(rows)].sort()).toEqual(["linkedin_content", "x"]);
    expect(connectedProviders(undefined).size).toBe(0);
  });
  it("tells ok, broken and none apart", () => {
    expect(channelHealth(rows, "linkedin_content")).toBe("ok");
    expect(channelHealth(rows, "x")).toBe("broken");
    expect(channelHealth(rows, "threads")).toBe("none");
    expect(channelHealth(rows, "instagram")).toBe("none");
    expect(channelHealth(undefined, "x")).toBe("none");
  });
});

describe("posts made outside Peakhour (lane NP)", () => {
  it("the row note says where the post was made, only for a native post", () => {
    expect(postMeta(post({ origin: "native" }), "Instagram")).toMatch(/ · Posted on Instagram$/);
    expect(postMeta(post({ origin: "peakhour" }), "Instagram")).not.toContain("Posted on");
    expect(postMeta(post({ origin: "native" }))).not.toContain("Posted on");
  });
  it("Reuse of a native post without words sends no text, never its title", () => {
    const u = new URL(`https://x.test${reuseHref("x", { text: "", title: "Post without text", origin: "native" }, "X")}`);
    expect(u.searchParams.has("text")).toBe(false);
    const p = new URL(`https://x.test${reuseHref("x", { text: "", title: "My title", origin: "peakhour" }, "X")}`);
    expect(p.searchParams.get("text")).toBe("My title");
  });
  it("WL: Reuse of a Peakhour post without words (a picture only) sends no text, never the label; one with a title still falls back to it", () => {
    const u = new URL(`https://x.test${reuseHref("instagram", { text: "", title: "Post without text", origin: "peakhour" }, "Instagram")}`);
    expect(u.searchParams.has("text")).toBe(false);
    expect(u.searchParams.get("label")).toBe("A Instagram post you can reuse");
  });
  it("a failed read is a failure line naming the app, never an empty state", () => {
    expect(outsideFailure("Instagram", { state: "ok", reason: null, lastOkAt: null })).toBeNull();
    expect(outsideFailure("Instagram", null)).toBeNull();
    // ★an X price row the team has to fix: the plain sentence, never the default of "tries again at the next read"
    expect(outsideFailure("X", { state: "failed", reason: "price_unavailable", lastOkAt: null })!.why).toBe("X price isn't set up. We've told the team.");
    const f = outsideFailure("Instagram", { state: "failed", reason: "needs_reauth", lastOkAt: null })!;
    expect(f.title).toBe("Couldn't read your Instagram posts.");
    expect(f.why).toContain("Log in to Instagram again");
    expect(f.why).not.toContain("Last read");
    expect(outsideFailure("Instagram", { state: "failed", reason: "throttled", lastOkAt: "2026-12-12T08:00:00.000Z" })!.why).toMatch(/Last read 12 Dec\.$/);
    expect(outsideFailure("X", { state: "failed", reason: "something_new", lastOkAt: null })!.why).toBe("It tries again at the next read.");
    expect(outsideFailure("Instagram", { state: "failed", reason: "internal_error", lastOkAt: null })!.why).toBe("Peakhour couldn't save your Instagram posts. We'll try again at the next read.");
  });
  it("the footnote follows the read: LinkedIn, off, waiting, normal", () => {
    expect(postsFootnote("linkedin", "LinkedIn", null)).toBe("Posts from your LinkedIn Pages.");
    expect(postsFootnote("facebook", "Facebook", { state: "ok", reason: null, lastOkAt: null })).toContain("you made on Facebook yourself");
    // ★never promised unless the read worked: off, waiting, failed and "no connection can read it" all say what the table holds
    for (const o of [{ state: "pending" as const, reason: null, lastOkAt: null }, { state: "failed" as const, reason: "throttled", lastOkAt: null }, null]) {
      expect(postsFootnote("x", "X", o)).toBe("Posts made with Peakhour. Posts you made on X yourself are not listed. Numbers are read once a day for posts made with Peakhour.");
    }
    // the table holds outside posts read earlier: a failed read says when it last read, and that newer ones are not listed yet; never "not listed" for rows that are listed
    expect(postsFootnote("x", "X", { state: "failed", reason: "throttled", lastOkAt: "2026-12-12T08:00:00.000Z" }, true)).toBe("Posts made with Peakhour and posts you made on X yourself. Last read 12 Dec; newer posts you made yourself are not listed yet. Numbers are read once a day for posts made with Peakhour.");
    expect(postsFootnote("x", "X", { state: "failed", reason: "throttled", lastOkAt: null }, true)).toContain("Newer posts you made yourself are not listed yet.");
    expect(postsFootnote("x", "X", { state: "off", reason: null, lastOkAt: null }, true)).toContain("posts you made on X yourself");
    expect(postsFootnote("x", "X", { state: "off", reason: null, lastOkAt: null }, true)).not.toContain("Posts you made on X yourself are not listed");
    // off names the switch
    expect(postsFootnote("x", "X", { state: "off", reason: null, lastOkAt: null })).toContain('Turn on "Read my X posts"');
  });
});
