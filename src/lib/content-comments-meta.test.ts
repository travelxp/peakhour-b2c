import { describe, expect, it, vi } from "vitest";
import type { EngagementApi, MetaComment } from "@/lib/api/meta-engagement";
import { loadMetaFeed, loadMoreComments, loadOlderPosts, mapBounded, MAX_OWNERS, POSTS_STEP } from "./content-comments-meta";

const cm = (id: string, over: Partial<MetaComment> = {}): MetaComment => ({ id, text: `t${id}`, createdTime: "2026-12-01", isHidden: false, likeCount: 0, canHide: true, canRemove: true, replies: [], repliesCursor: null, ...over });
const posts = (owner: string, n: number) => Array.from({ length: n }, (_, i) => ({ id: `${owner}-p${i}`, text: `post ${i}`, createdTime: "2026-12-01" }));

function fake(over: Partial<EngagementApi> = {}) {
  let inflight = 0;
  let peak = 0;
  const eng = {
    name: "Facebook",
    owners: vi.fn(async () => [{ id: "pg1", label: "Page One" }, { id: "pg2", label: "Page Two" }]),
    posts: vi.fn(async (owner: string, limit?: number) => posts(owner, Math.min(limit ?? 25, 30))),
    comments: vi.fn(async (_o: string, post: string) => {
      inflight++;
      peak = Math.max(peak, inflight);
      await new Promise((r) => setTimeout(r, 2));
      inflight--;
      return { comments: [cm(`c-${post}`)], nextCursor: null };
    }),
    replies: vi.fn(), reply: vi.fn(), hide: vi.fn(), remove: vi.fn(),
    ...over,
  } as unknown as EngagementApi;
  return { eng, peak: () => peak };
}

describe("loading Facebook and Instagram comments for the queue", () => {
  it("reads every Page, not just the first, and tags each comment with its Page", async () => {
    const { eng } = fake();
    const feed = await loadMetaFeed(eng, "facebook");
    expect(eng.posts).toHaveBeenCalledTimes(2);
    expect(new Set(feed.rows.map((r) => r.ownerLabel))).toEqual(new Set(["Page One", "Page Two"]));
    expect(feed.rows).toHaveLength(POSTS_STEP * 2);
  });
  it("reads Facebook posts without a comment count and keeps those that have comments", async () => {
    const { eng } = fake({ comments: vi.fn(async (_o: string, post: string) => ({ comments: post.endsWith("p3") ? [cm("only")] : [], nextCursor: null })) } as never);
    const feed = await loadMetaFeed(eng, "facebook");
    expect(feed.rows.map((r) => r.id)).toEqual(["only", "only"]);
  });
  it("skips Instagram media that say they have no comments", async () => {
    const { eng } = fake({ posts: vi.fn(async () => [{ id: "m0", createdTime: "x", commentCount: 0 }, { id: "m1", createdTime: "x", commentCount: 3 }]) } as never);
    await loadMetaFeed(eng, "instagram");
    expect(vi.mocked(eng.comments).mock.calls.map((c) => c[1])).toEqual(["m1", "m1"]);
  });
  it("runs the reads in parallel but never more than six at once", async () => {
    const { eng, peak } = fake();
    await loadMetaFeed(eng, "facebook");
    expect(peak()).toBeGreaterThan(1);
    expect(peak()).toBeLessThanOrEqual(6);
  });
  it("caps how many accounts one load reads", async () => {
    const { eng } = fake({ owners: vi.fn(async () => Array.from({ length: 10 }, (_, i) => ({ id: `o${i}`, label: `O${i}` }))) } as never);
    expect((await loadMetaFeed(eng, "facebook")).owners).toHaveLength(MAX_OWNERS);
  });
  it("older posts adds only posts not read yet, with a larger limit", async () => {
    const { eng } = fake();
    const first = await loadMetaFeed(eng, "facebook");
    const next = await loadOlderPosts(eng, "facebook", first);
    expect(eng.posts).toHaveBeenLastCalledWith("pg2", POSTS_STEP * 2);
    expect(next.rows).toHaveLength(POSTS_STEP * 4);
    expect(new Set(next.rows.map((r) => r.id)).size).toBe(next.rows.length);
  });
  it("says the posts ran out when a Page returns fewer than asked for", async () => {
    const { eng } = fake({ posts: vi.fn(async (o: string) => posts(o, 3)) } as never);
    expect((await loadMetaFeed(eng, "facebook")).exhausted).toBe(true);
  });
  it("loads the next page of comments from each saved cursor", async () => {
    const comments = vi.fn(async (_o: string, post: string, after?: string) => (after ? { comments: [cm("later")], nextCursor: null } : { comments: [cm("first")], nextCursor: "cur" }));
    const { eng } = fake({ owners: vi.fn(async () => [{ id: "pg1", label: "P" }]), posts: vi.fn(async () => posts("pg1", 1)), comments } as never);
    const feed = await loadMetaFeed(eng, "facebook");
    expect(feed.cursors).toHaveLength(1);
    const next = await loadMoreComments(eng, "facebook", feed);
    expect(comments).toHaveBeenLastCalledWith("pg1", "pg1-p0", "cur");
    expect(next.rows.map((r) => r.id)).toEqual(["first", "later"]);
    expect(next.cursors).toEqual([]);
  });
  it("mapBounded keeps results in order", async () => {
    expect(await mapBounded([3, 1, 2], 2, async (n) => { await new Promise((r) => setTimeout(r, n)); return n * 2; })).toEqual([6, 2, 4]);
  });
});
