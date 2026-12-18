import type { EngagementApi, MetaCommentPage, Owner } from "@/lib/api/meta-engagement";
import { fromMeta, type CommentRow } from "@/lib/content-comments";

/**
 * Loading Facebook and Instagram comments for the Comments queue. A business moderates ONE Page and ONE Instagram account: the
 * ones it saved (the api serves posts and comments for those only). First load: the newest posts, then comments for the posts
 * that have some, at most FIRST_LOAD_POSTS of them, about ten calls. Everything older comes through "Load older posts".
 * Calls run in parallel: the first load reads up to FIRST_LOAD_POSTS posts' comments at once (one provider round: eight parallel requests over HTTP/2, accepted; the same number of calls as before, no extra); everything else (older posts, more comments) runs at most CONCURRENCY at once, and each settles on its own: one post whose comments fail costs
 * that post, not the channel. Pure of React so it is tested with a fake `EngagementApi`.
 */

/** Posts read on the first load, and again for each "Load older posts". */
export const POSTS_STEP = 12;
/** Posts whose comments are read in one load. */
export const FIRST_LOAD_POSTS = 8;
export const MAX_POSTS = 96;
export const CONCURRENCY = 6;

/** A post whose comments run past the first page: where to read on. */
export interface PostCursor {
  owner: string;
  ownerLabel: string;
  postId: string;
  postText: string | undefined;
  cursor: string;
}

export interface MetaFeed {
  rows: CommentRow[];
  /** The saved Page or account; null when the business has not saved one. */
  owner: Owner | null;
  /** Posts already handled (comments read, or none to read), so "older posts" adds only new ones. */
  seen: string[];
  postLimit: number;
  /** Posts whose comments have another page. */
  cursors: PostCursor[];
  /** Nothing older is left to load. */
  exhausted: boolean;
  /** Posts or pages whose comments could not be read this time. */
  failed: number;
  /** Comment ids with a hide or delete in flight: a reload must not override them. */
  pending: string[];
  /** Comment ids deleted here: a reload that started earlier must not bring them back. */
  removed: string[];
}

export type Settled<R> = { ok: true; value: R } | { ok: false; error: unknown };

/** `fn` over every item, at most `limit` at a time, each settling on its own, results in order. */
export async function mapSettled<T, R>(items: readonly T[], limit: number, fn: (item: T) => Promise<R>): Promise<Settled<R>[]> {
  const out = new Array<Settled<R>>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      try {
        out[i] = { ok: true, value: await fn(items[i]!) };
      } catch (error) {
        out[i] = { ok: false, error };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

type Chan = "facebook" | "instagram";
interface Post { id: string; text?: string; commentCount?: number }

/** Read comments for the posts in `posts` that have some, up to FIRST_LOAD_POSTS of them. */
async function readPosts(eng: EngagementApi, channel: Chan, owner: Owner, posts: readonly Post[], seen: ReadonlySet<string>, limit: number = CONCURRENCY) {
  const fresh = posts.filter((p) => !seen.has(p.id));
  // a count of 0 means nothing to read; a post whose count the api does not give is read to find out
  const withComments = fresh.filter((p) => (p.commentCount ?? 1) > 0);
  const slots = withComments.slice(0, FIRST_LOAD_POSTS);
  const handled = new Set(slots.map((p) => p.id));
  for (const p of fresh) if ((p.commentCount ?? 1) <= 0) handled.add(p.id);
  const pages = await mapSettled(slots, limit, (p): Promise<MetaCommentPage> => eng.comments(owner.id, p.id));
  const rows: CommentRow[] = [];
  const cursors: PostCursor[] = [];
  let failed = 0;
  pages.forEach((r, i) => {
    const post = slots[i]!;
    // a post that failed is not marked handled, so "Load older posts" tries it again
    if (!r.ok) { failed++; handled.delete(post.id); return; }
    for (const c of r.value.comments) rows.push(...fromMeta(channel, owner.id, post.id, post.text, c, owner.label));
    if (r.value.nextCursor) cursors.push({ owner: owner.id, ownerLabel: owner.label, postId: post.id, postText: post.text, cursor: r.value.nextCursor });
  });
  return { rows, cursors, failed, handled };
}

export async function loadMetaFeed(eng: EngagementApi, channel: Chan): Promise<MetaFeed> {
  const empty = { rows: [], seen: [], postLimit: POSTS_STEP, cursors: [], exhausted: true, failed: 0, pending: [], removed: [] };
  const owner = (await eng.owners())[0] ?? null;
  if (!owner) return { ...empty, owner: null };
  const posts = await eng.posts(owner.id, POSTS_STEP);
  // the first load reads all FIRST_LOAD_POSTS at once: one provider round, not two (same number of calls)
  const r = await readPosts(eng, channel, owner, posts, new Set(), FIRST_LOAD_POSTS);
  const unread = posts.some((p) => !r.handled.has(p.id));
  return { ...empty, owner, rows: r.rows, seen: [...r.handled], cursors: r.cursors, failed: r.failed, exhausted: posts.length < POSTS_STEP && !unread };
}

/** The next POSTS_STEP older posts, with their comments, added to the feed. */
export async function loadOlderPosts(eng: EngagementApi, channel: Chan, feed: MetaFeed): Promise<MetaFeed> {
  if (!feed.owner) return feed;
  const postLimit = Math.min(feed.postLimit + POSTS_STEP, MAX_POSTS);
  const posts = await eng.posts(feed.owner.id, postLimit);
  const r = await readPosts(eng, channel, feed.owner, posts, new Set(feed.seen));
  const unread = posts.some((p) => !feed.seen.includes(p.id) && !r.handled.has(p.id));
  const reachedEnd = posts.length < postLimit || postLimit >= MAX_POSTS;
  return {
    ...feed,
    rows: [...feed.rows, ...r.rows],
    seen: [...feed.seen, ...r.handled],
    postLimit,
    cursors: [...feed.cursors, ...r.cursors],
    failed: feed.failed + r.failed,
    exhausted: reachedEnd && !unread,
  };
}

/** The next page of top-level comments on every post that has one. */
export async function loadMoreComments(eng: EngagementApi, channel: Chan, feed: MetaFeed): Promise<MetaFeed> {
  const pages = await mapSettled(feed.cursors, CONCURRENCY, (c) => eng.comments(c.owner, c.postId, c.cursor));
  const have = new Set(feed.rows.map((r) => r.id));
  const rows: CommentRow[] = [];
  const cursors: PostCursor[] = [];
  let failed = 0;
  pages.forEach((r, i) => {
    const c = feed.cursors[i]!;
    if (!r.ok) { failed++; cursors.push(c); return; } // keep the cursor, so a retry reads the same page
    for (const m of r.value.comments) rows.push(...fromMeta(channel, c.owner, c.postId, c.postText, m, c.ownerLabel).filter((x) => !have.has(x.id)));
    if (r.value.nextCursor) cursors.push({ ...c, cursor: r.value.nextCursor });
  });
  return { ...feed, rows: [...feed.rows, ...rows], cursors, failed: feed.failed + failed };
}

/**
 * What the cache should hold after "Load more" / "Load older posts" finished. `snapshot` is the feed the click started from.
 * Only rows that were not in it are added to the CURRENT feed, so a comment deleted (or hidden) while this loaded is neither
 * brought back nor reverted.
 */
export function mergeLoaded(current: MetaFeed, next: MetaFeed, snapshot: MetaFeed): MetaFeed {
  const before = new Set(snapshot.rows.map((r) => r.id));
  const have = new Set(current.rows.map((r) => r.id));
  const gone = new Set(current.removed);
  const added = next.rows.filter((r) => !before.has(r.id) && !have.has(r.id) && !gone.has(r.id));
  return { ...next, rows: [...current.rows, ...added], pending: current.pending, removed: current.removed };
}

/**
 * A reload of the first page, merged into what is on screen instead of replacing it: rows of older pages stay, rows of the
 * posts just re-read are refreshed, a comment with a hide or delete in flight keeps its on-screen state, and one deleted here
 * does not return.
 */
export function mergeReload(prev: MetaFeed | undefined, fresh: MetaFeed): MetaFeed {
  if (!prev || !prev.owner || prev.owner.id !== fresh.owner?.id) return fresh;
  const reread = new Set(fresh.seen);
  const gone = new Set(prev.removed);
  const holdOn = new Set(prev.pending);
  const prevById = new Map(prev.rows.map((r) => [r.id, r]));
  const freshIds = new Set(fresh.rows.map((r) => r.id));
  // the oldest top-level comment of each re-read post the fresh first page shows: newer ones that it lacks are proven deleted
  const oldest = new Map<string, string>();
  for (const r of fresh.rows) if (!r.parentId) { const at = oldest.get(r.target.postId ?? ""); if (!at || r.at < at) oldest.set(r.target.postId ?? "", r.at); }
  const survives = (r: CommentRow): boolean => {
    if (holdOn.has(r.id)) return true;
    const post = r.target.postId ?? "";
    if (!reread.has(post)) return true; // a post this reload did not read
    if (freshIds.has(r.id)) return false; // refreshed from the fresh copy below
    // a row the fresh first page lacks: a reply (from "Show more replies") or a top-level comment from a later page stays; one the
    // first page should have shown, because it is newer than the oldest it shows, was deleted
    if (r.parentId) return true;
    const edge = oldest.get(post);
    return edge !== undefined && r.at < edge;
  };
  const kept = prev.rows.filter(survives);
  const keptIds = new Set(kept.map((r) => r.id));
  const refreshed = fresh.rows.filter((r) => !gone.has(r.id) && !keptIds.has(r.id)).map((r) => (holdOn.has(r.id) ? (prevById.get(r.id) ?? r) : r));
  const prevCursor = new Map(prev.cursors.map((c) => [c.postId, c]));
  return {
    ...prev,
    rows: [...kept.filter((r) => !gone.has(r.id)), ...refreshed],
    // a post paged further on screen keeps its own cursor; the others take the fresh one
    cursors: [...prev.cursors, ...fresh.cursors.filter((c) => !prevCursor.has(c.postId))],
    seen: [...new Set([...prev.seen, ...fresh.seen])],
    failed: fresh.failed,
  };
}
