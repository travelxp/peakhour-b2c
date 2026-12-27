import { describe, expect, it, vi } from "vitest";
import type { EngagementApi, MetaComment } from "@/lib/api/meta-engagement";
import { CONCURRENCY, FIRST_LOAD_POSTS, POSTS_STEP, loadMetaFeed, loadMoreComments, loadOlderPosts, mapSettled, mergeLoaded, mergeReload, type MetaFeed } from "./content-comments-meta";

const cm = (id: string, over: Partial<MetaComment> = {}): MetaComment => ({ id, text: `t${id}`, createdTime: "2026-12-01", isHidden: false, likeCount: 0, canHide: true, canRemove: true, replies: [], repliesCursor: null, ...over });
const posts = (n: number, count: number | undefined = 1) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, text: `post ${i}`, createdTime: "2026-12-01", commentCount: count }));

function fake(over: Record<string, unknown> = {}) {
  return {
    name: "Facebook",
    owners: vi.fn(async () => [{ id: "pg1", label: "Page One" }]),
    posts: vi.fn(async (_o: string, limit?: number) => posts(Math.min(limit ?? 25, 30))),
    comments: vi.fn(async (_o: string, post: string) => ({ comments: [cm(`c-${post}`)], nextCursor: null })),
    replies: vi.fn(), reply: vi.fn(), hide: vi.fn(), remove: vi.fn(),
    ...over,
  } as unknown as EngagementApi;
}

describe("loading Facebook and Instagram comments for the queue", () => {
  it("reads only the business's saved Page, never another one the login holds", async () => {
    const eng = fake();
    const feed = await loadMetaFeed(eng, "facebook");
    expect(eng.owners).toHaveBeenCalledTimes(1);
    expect(vi.mocked(eng.posts).mock.calls.map((c) => c[0])).toEqual(["pg1"]);
    expect(feed.owner?.label).toBe("Page One");
  });
  it("a business with no saved Page gets an empty feed that says so, and no post or comment call", async () => {
    const eng = fake({ owners: vi.fn(async () => []) });
    const feed = await loadMetaFeed(eng, "facebook");
    expect(feed.owner).toBeNull();
    expect(feed.rows).toEqual([]);
    expect(eng.posts).not.toHaveBeenCalled();
  });
  it("skips posts with no comments and reads at most eight of the rest: about ten calls on landing", async () => {
    const eng = fake({ posts: vi.fn(async () => posts(POSTS_STEP).map((p, i) => ({ ...p, commentCount: i % 2 ? 0 : 3 }))) });
    const feed = await loadMetaFeed(eng, "facebook");
    expect(vi.mocked(eng.comments).mock.calls.map((c) => c[1])).toEqual(["p0", "p2", "p4", "p6", "p8", "p10"]);
    expect(feed.rows).toHaveLength(6);
    const many = fake();
    await loadMetaFeed(many, "facebook");
    expect(vi.mocked(many.comments)).toHaveBeenCalledTimes(FIRST_LOAD_POSTS);
    expect(vi.mocked(many.owners).mock.calls.length + vi.mocked(many.posts).mock.calls.length + FIRST_LOAD_POSTS).toBeLessThanOrEqual(10);
  });
  const gated = () => {
    const state = { running: 0, peak: 0, started: [] as string[] };
    const eng = fake({ comments: vi.fn(async (_o: string, post: string) => { state.running++; state.peak = Math.max(state.peak, state.running); state.started.push(post); await new Promise((r) => setTimeout(r, 5)); state.running--; return { comments: [cm(`c-${post}`)], nextCursor: null }; }) });
    return { state, eng };
  };
  it("reads the first load's 8 posts in ONE round: all 8 start before any finishes", async () => {
    const { state, eng } = gated();
    await loadMetaFeed(eng, "facebook");
    expect(state.started).toHaveLength(8);
    expect(state.peak).toBe(8);
  });
  it("older posts and more comments still run at most 6 at a time", async () => {
    const { state, eng } = gated();
    const feed = await loadMetaFeed(eng, "facebook");
    state.peak = 0;
    await loadOlderPosts(eng, "facebook", { ...feed, seen: [], postLimit: POSTS_STEP });
    expect(state.peak).toBe(6);
    expect(CONCURRENCY).toBe(6);
  });
  it("one post whose comments fail costs that post, not the channel", async () => {
    const eng = fake({ comments: vi.fn(async (_o: string, post: string) => { if (post === "p1") throw new Error("404"); return { comments: [cm(`c-${post}`)], nextCursor: null }; }) });
    const feed = await loadMetaFeed(eng, "facebook");
    expect(feed.failed).toBe(1);
    expect(feed.rows).toHaveLength(FIRST_LOAD_POSTS - 1);
    expect(feed.seen).not.toContain("p1"); // tried again by "Load older posts"
  });
  it("older posts reads the posts the first load left, with a larger window, and only new ones", async () => {
    const eng = fake();
    const first = await loadMetaFeed(eng, "facebook");
    const next = await loadOlderPosts(eng, "facebook", first);
    expect(eng.posts).toHaveBeenLastCalledWith("pg1", POSTS_STEP * 2);
    expect(new Set(next.rows.map((r) => r.id)).size).toBe(next.rows.length);
    expect(next.rows.length).toBeGreaterThan(first.rows.length);
    expect(next.exhausted).toBe(false);
  });
  it("says nothing older is left once a short list comes back with every post handled", async () => {
    const eng = fake({ posts: vi.fn(async () => posts(3)) });
    expect((await loadMetaFeed(eng, "facebook")).exhausted).toBe(true);
  });
  it("loads the next page of comments from each saved cursor, and keeps a cursor whose page failed", async () => {
    let fail = true;
    const comments = vi.fn(async (_o: string, _p: string, after?: string) => {
      if (!after) return { comments: [cm("first")], nextCursor: "cur" };
      if (fail) throw new Error("x");
      return { comments: [cm("later")], nextCursor: null };
    });
    const eng = fake({ posts: vi.fn(async () => posts(1)), comments });
    const feed = await loadMetaFeed(eng, "facebook");
    const failed = await loadMoreComments(eng, "facebook", feed);
    expect(failed.failed).toBe(1);
    expect(failed.cursors).toHaveLength(1);
    fail = false;
    const next = await loadMoreComments(eng, "facebook", failed);
    expect(next.rows.map((r) => r.id)).toEqual(["first", "later"]);
    expect(next.cursors).toEqual([]);
  });
});

describe("mapSettled", () => {
  it("never runs more than CONCURRENCY at once, and reaches it, with 24 calls", async () => {
    let running = 0;
    let peak = 0;
    const gates: Array<() => void> = [];
    const done = mapSettled(Array.from({ length: 24 }, (_, i) => i), CONCURRENCY, async (n) => {
      running++;
      peak = Math.max(peak, running);
      await new Promise<void>((r) => gates.push(r));
      running--;
      return n;
    });
    // release the calls one at a time as they start, so the pool has to refill
    while (gates.length || running) {
      await Promise.resolve();
      gates.shift()?.();
      await new Promise((r) => setTimeout(r, 0));
    }
    const out = await done;
    expect(peak).toBe(6);
    expect(out.every((r) => r.ok)).toBe(true);
    expect(out.map((r) => (r.ok ? r.value : -1))).toEqual(Array.from({ length: 24 }, (_, i) => i));
  });
  it("a failed call is its own result and the rest still finish", async () => {
    const out = await mapSettled([1, 2, 3], 2, async (n) => { if (n === 2) throw new Error("no"); return n; });
    expect(out.map((r) => r.ok)).toEqual([true, false, true]);
  });
});

const feedOf = (ids: string[], over: Partial<MetaFeed> = {}): MetaFeed => ({
  rows: ids.map((id) => ({ key: `facebook:${id}`, channel: "facebook", id, author: id, text: id, on: "p", at: "2026-12-01", open: true, category: null, target: { owner: "pg1", postId: `post-${id[0]}`, commentId: id } })),
  owner: { id: "pg1", label: "P" }, seen: [], postLimit: 12, cursors: [], exhausted: false, failed: 0, pending: [], removed: [], ...over,
});

describe("merging what loaded into what is on screen", () => {
  it("a comment deleted while Load more ran does not come back", () => {
    const snapshot = feedOf(["a", "b"]);
    const next = feedOf(["a", "b", "c"]);
    const current = feedOf(["b"], { removed: ["a"] }); // a was deleted meanwhile
    expect(mergeLoaded(current, next, snapshot).rows.map((r) => r.id)).toEqual(["b", "c"]);
  });
  it("keeps the hide made while it loaded", () => {
    const snapshot = feedOf(["a"]);
    const current = feedOf(["a"]);
    current.rows[0]!.hidden = true;
    const merged = mergeLoaded(current, feedOf(["a", "c"]), snapshot);
    expect(merged.rows.find((r) => r.id === "a")!.hidden).toBe(true);
  });
  it("a reload keeps older pages, refreshes the posts it re-read, and leaves a comment with a hide in flight alone", () => {
    const prev = feedOf(["a1", "a2", "b1"], { pending: ["a1"], seen: ["post-a", "post-b"] });
    prev.rows[0]!.hidden = true; // optimistic hide, not yet confirmed
    const fresh = feedOf(["a1", "a3"], { seen: ["post-a"] }); // server still says a1 visible
    const merged = mergeReload(prev, fresh);
    expect(merged.rows.map((r) => r.id).sort()).toEqual(["a1", "a3", "b1"]);
    expect(merged.rows.find((r) => r.id === "a1")!.hidden).toBe(true);
    expect(merged.rows.find((r) => r.id === "b1")).toBeTruthy();
  });
  it("a reload does not bring back a comment deleted here", () => {
    const prev = feedOf(["b1"], { removed: ["a1"], seen: ["post-b"] });
    const merged = mergeReload(prev, feedOf(["a1", "b1"], { seen: ["post-a", "post-b"] }));
    expect(merged.rows.map((r) => r.id)).toEqual(["b1"]);
  });
  it("a reload keeps comments from later pages and show-more replies of a re-read post, and drops one the first page proves deleted", () => {
    const at = (id: string, d: string, parentId?: string) => ({ id, at: d, parentId });
    const prev = feedOf(["a1", "a2", "a3", "a4"], { seen: ["post-a"], cursors: [{ owner: "pg1", ownerLabel: "P", postId: "post-a", postText: "t", cursor: "page3" }] });
    Object.assign(prev.rows[0]!, at("a1", "2026-12-09")); // first page
    Object.assign(prev.rows[1]!, at("a2", "2026-12-08")); // first page; since deleted on Facebook
    Object.assign(prev.rows[2]!, at("a3", "2026-12-01")); // page 2, loaded by "Load more comments"
    Object.assign(prev.rows[3]!, at("a4", "2026-12-08", "a1")); // a reply loaded by "Show more replies"
    const fresh = feedOf(["a1", "a9"], { seen: ["post-a"], cursors: [{ owner: "pg1", ownerLabel: "P", postId: "post-a", postText: "t", cursor: "page2" }] });
    Object.assign(fresh.rows[0]!, at("a1", "2026-12-09"));
    Object.assign(fresh.rows[1]!, at("a9", "2026-12-07"));
    const merged = mergeReload(prev, fresh);
    expect(merged.rows.map((r) => r.id).sort()).toEqual(["a1", "a3", "a4", "a9"]);
    expect(merged.cursors.map((c) => c.cursor)).toEqual(["page3"]); // keeps where it had paged to
  });
});

