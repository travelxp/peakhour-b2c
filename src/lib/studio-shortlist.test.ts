import { describe, expect, it } from "vitest";
import type { ShortlistItem } from "@/lib/api/creative-studio";
import { ceilToFive, channelChips, filterShortlist, keptLine, NO_FILTERS, postCount, postMeta, postsLabel } from "@/lib/studio-shortlist";

const item = (over: Partial<ShortlistItem> = {}): ShortlistItem => ({
  creativeId: "c1",
  previewId: "p1",
  state: "shortlisted",
  headline: "Hamper on banana leaf",
  productTitle: null,
  thumbUrl: null,
  likedAt: null,
  lapsed: false,
  waitingLong: false,
  post: { title: "Christmas hamper teaser", channels: ["instagram"], day: "2026-12-12T00:00:00.000Z", planned: true },
  ...over,
});
const scratch = (over: Partial<ShortlistItem> = {}) => item({ creativeId: "c9", previewId: "p9", headline: "A bowl of rasam", post: null, ...over });
const DAY = new Date("2026-12-12T00:00:00.000Z").toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" });
const f = (over: Partial<Parameters<typeof filterShortlist>[1]> = {}) => ({ ...NO_FILTERS, tab: "waiting" as const, ...over });

describe("the Shortlist tabs", () => {
  const rows = [item(), item({ previewId: "p2", creativeId: "c2", post: { title: "Office gifting", channels: ["linkedin"], day: null, planned: true } }), scratch()];
  it("Waiting on you holds previews for a post; Not for a post yet holds only those for none", () => {
    expect(filterShortlist(rows, f()).map((i) => i.previewId)).toEqual(["p1", "p2"]);
    expect(filterShortlist(rows, f({ tab: "scratch" })).map((i) => i.previewId)).toEqual(["p9"]);
  });
  it("an api that predates `post` leaves every preview under Waiting on you, never under Not for a post yet", () => {
    const old = item();
    delete (old as { post?: unknown }).post;
    expect(filterShortlist([old], f()).length).toBe(1);
    expect(filterShortlist([old], f({ tab: "scratch" })).length).toBe(0);
  });
  it("counts posts, not previews", () => {
    expect(postCount([item(), item({ previewId: "p2" }), item({ previewId: "p3", creativeId: "c3" })])).toBe(2);
    expect(postsLabel(1)).toBe("1 post");
    expect(postsLabel(2)).toBe("2 posts");
  });
});

describe("channel chips, search and More filters", () => {
  const rows = [
    item(),
    item({ previewId: "p2", creativeId: "c2", headline: "Ten hampers on a desk", productTitle: "Gift box", post: { title: "Office gifting", channels: ["linkedin"], day: null, planned: true }, waitingLong: true }),
    item({ previewId: "p3", creativeId: "c3", headline: "Ribbon", lapsed: true, post: { title: "Both", channels: ["instagram", "linkedin"], day: null, planned: true } }),
  ];
  it("chips list each channel once, in the order met, with the app's name", () => {
    expect(channelChips(rows)).toEqual([{ key: "instagram", label: "Instagram" }, { key: "linkedin", label: "LinkedIn" }]);
  });
  it("a channel keeps the previews whose post is on it", () => {
    expect(filterShortlist(rows, f({ channel: "linkedin" })).map((i) => i.previewId)).toEqual(["p2", "p3"]);
  });
  it("search looks in the name, the product, the post and its channels, ignoring case and accents", () => {
    expect(filterShortlist(rows, f({ query: "DESK" })).map((i) => i.previewId)).toEqual(["p2"]);
    expect(filterShortlist(rows, f({ query: "gift box" })).map((i) => i.previewId)).toEqual(["p2"]);
    expect(filterShortlist(rows, f({ query: "christmas" })).map((i) => i.previewId)).toEqual(["p1"]);
    expect(filterShortlist(rows, f({ query: "linkedin" })).map((i) => i.previewId)).toEqual(["p2", "p3"]);
    expect(filterShortlist(rows, f({ query: "zzz" }))).toEqual([]);
  });
  it("More filters: waiting more than 3 days, and changed since hearted", () => {
    expect(filterShortlist(rows, f({ waitingLongOnly: true })).map((i) => i.previewId)).toEqual(["p2"]);
    expect(filterShortlist(rows, f({ changedOnly: true })).map((i) => i.previewId)).toEqual(["p3"]);
  });
});

describe("headings and the price ceiling", () => {
  it("the kept line and the post's meta", () => {
    expect(keptLine(3)).toBe("3 kept · pick 1 for the final");
    expect(postMeta({ title: "x", channels: ["instagram"], day: "2026-12-12T00:00:00.000Z", planned: true })).toBe(`Instagram · ${DAY}`);
    expect(postMeta({ title: "x", channels: [], day: null, planned: false })).toBe("");
  });
  it("a ceiling rounds UP to the next 5 and is never below the real figure", () => {
    expect(ceilToFive(120)).toBe(120);
    expect(ceilToFive(121)).toBe(125);
    expect(ceilToFive(118)).toBe(120);
    expect(ceilToFive(1)).toBe(5);
    expect(ceilToFive(0)).toBe(0);
    for (const n of [7, 53, 117, 119]) expect(ceilToFive(n)).toBeGreaterThanOrEqual(n);
  });
});

describe("MAKE3 round 2: the channel filter belongs to the waiting tab", () => {
  it("is ignored on the scratch tab", () => {
    const rows = [{ creativeId: "c9", previewId: "p9", headline: "x", productTitle: null, post: null, lapsed: false, waitingLong: false } as never];
    expect(filterShortlist(rows, { ...NO_FILTERS, tab: "scratch", channel: "linkedin" }).map((i) => i.previewId)).toEqual(["p9"]);
  });
});

describe("the numbering list is pinned (api shortlist.ts LANDED)", () => {
  it("every state is placed: the six the api counts are numbered, all others are not", async () => {
    const { LANDED_PREVIEW_STATES, isLandedTile } = await import("@/lib/studio-flow");
    const { PREVIEW_STATES } = await import("@/lib/api/creative-studio");
    expect([...LANDED_PREVIEW_STATES].sort()).toEqual(["final_blocked", "final_failed", "final_ready", "finalizing", "ready", "shortlisted"]);
    // a state added to the type's list must be placed here or this fails
    expect([...PREVIEW_STATES].sort()).toEqual(["dropped", "failed", "final_blocked", "final_failed", "final_ready", "finalizing", "ready", "rendering", "shortlisted", "skipped"]);
    for (const state of PREVIEW_STATES) expect(isLandedTile({ state } as never), state).toBe((LANDED_PREVIEW_STATES as string[]).includes(state));
  });
});
