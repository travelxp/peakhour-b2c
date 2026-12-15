import { describe, expect, it } from "vitest";
import { META_POST_ID, boostInGrowthHref, boostPostFromParams, boostSuggestion, metaPostKind } from "./boost-link";

describe("the link from a channel page into Boost a post", () => {
  it("names the goal, the Instagram and Facebook channel and the post, and reads back the same post", () => {
    const href = boostInGrowthHref({ id: "555_777", label: "Spring window" });
    expect(href.startsWith("/dashboard/growth/campaigns/new?")).toBe(true);
    const q = new URL(href, "https://x.test").searchParams;
    expect([q.get("goal"), q.get("channel"), q.get("post"), q.get("label")]).toEqual(["boost_post", "meta", "555_777", "Spring window"]);
    expect(boostPostFromParams((k) => q.get(k))).toEqual({ id: "555_777", label: "Spring window" });
  });
  it("knows a Facebook post (page_post) from an Instagram post (digits)", () => {
    expect(metaPostKind("555_777")).toBe("facebook");
    expect(metaPostKind("17900000000000001")).toBe("instagram");
  });
  it("trusts only a post id of the right shape, and only with the Boost a post goal", () => {
    for (const bad of ["", "abc", "1_2_3", "javascript:1", "urn:li:share:1", "12 34"]) expect(META_POST_ID.test(bad)).toBe(false);
    const get = (m: Record<string, string>) => (k: string) => m[k] ?? null;
    expect(boostPostFromParams(get({ goal: "boost_post", post: "abc" }))).toBeNull();
    expect(boostPostFromParams(get({ goal: "orders", post: "555_777" }))).toBeNull();
    expect(boostPostFromParams(get({ post: "555_777" }))).toBeNull();
  });
});

describe("which post a channel page suggests", () => {
  const row = (id: string, o: Partial<{ text: string; date: string; likes: number; comments: number }> = {}) => ({ id, text: "words", date: "2026-11-01T00:00:00Z", ...o });
  it("the post with the most likes and comments is the one working well", () => {
    const s = boostSuggestion([row("a", { likes: 3, comments: 1 }), row("b", { likes: 20, comments: 5 }), row("c", { likes: 9 })]);
    expect(s).toMatchObject({ working: true, likes: 20, comments: 5, row: { id: "b" } });
  });
  it("with no numbers listed (Facebook) it offers the newest post with words, and does not say it is working", () => {
    const s = boostSuggestion([row("old", { date: "2026-10-01T00:00:00Z" }), row("new", { date: "2026-11-05T00:00:00Z" }), row("pic", { text: "", date: "2026-11-09T00:00:00Z" })]);
    expect(s).toMatchObject({ working: false, row: { id: "new" } });
  });
  it("suggests nothing for a page with no posts", () => {
    expect(boostSuggestion([])).toBeNull();
  });
});
