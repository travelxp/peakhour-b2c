import type { EngagementApi, MetaCommentPage, Owner } from "@/lib/api/meta-engagement";
import { fromMeta, type CommentRow } from "@/lib/content-comments";

/**
 * Loading Facebook and Instagram comments for the Comments queue: every Page or account the business has, the newest posts of each,
 * their comments with the first replies. Calls run in parallel but never more than CONCURRENCY at once, so a business with many
 * Pages gets a bounded burst, not a waterfall and not a flood. Pure of React so it is tested with a fake `EngagementApi`.
 */

export const MAX_OWNERS = 6;
/** Posts read per account on the first load, and again for each "Load older posts". */
export const POSTS_STEP = 12;
export const MAX_POSTS = 96;
const CONCURRENCY = 6;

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
  owners: Owner[];
  /** Posts already read, so "older posts" adds only new ones. */
  seen: string[];
  postLimit: number;
  /** Posts whose comments have another page. */
  cursors: PostCursor[];
  /** The newest-first post list ran out before the limit, so there is nothing older. */
  exhausted: boolean;
}

/** `fn` over every item, at most `limit` at a time, results in order. */
export async function mapBounded<T, R>(items: readonly T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

interface Slot { owner: Owner; post: { id: string; text?: string } }

async function readSlots(eng: EngagementApi, channel: "facebook" | "instagram", owners: readonly Owner[], limit: number, seen: ReadonlySet<string>) {
  const lists = await mapBounded(owners, CONCURRENCY, async (owner) => ({ owner, posts: await eng.posts(owner.id, limit) }));
  const slots: Slot[] = [];
  let exhausted = true;
  for (const { owner, posts } of lists) {
    if (posts.length >= limit) exhausted = false;
    // Instagram says how many comments a media has; Facebook does not, so its posts are all read
    for (const p of posts) if (!seen.has(p.id) && (channel === "facebook" || (p.commentCount ?? 1) > 0)) slots.push({ owner, post: p });
  }
  return { slots, exhausted, readIds: lists.flatMap((l) => l.posts.map((p) => p.id)) };
}

async function readComments(eng: EngagementApi, channel: "facebook" | "instagram", slots: readonly Slot[]) {
  const pages = await mapBounded(slots, CONCURRENCY, async (s): Promise<MetaCommentPage> => eng.comments(s.owner.id, s.post.id));
  const rows = pages.flatMap((page, i) => page.comments.flatMap((c) => fromMeta(channel, slots[i]!.owner.id, slots[i]!.post.id, slots[i]!.post.text, c, slots[i]!.owner.label)));
  const cursors: PostCursor[] = pages.flatMap((page, i) => (page.nextCursor ? [{ owner: slots[i]!.owner.id, ownerLabel: slots[i]!.owner.label, postId: slots[i]!.post.id, postText: slots[i]!.post.text, cursor: page.nextCursor }] : []));
  return { rows, cursors };
}

export async function loadMetaFeed(eng: EngagementApi, channel: "facebook" | "instagram"): Promise<MetaFeed> {
  const owners = (await eng.owners()).slice(0, MAX_OWNERS);
  const { slots, exhausted, readIds } = await readSlots(eng, channel, owners, POSTS_STEP, new Set());
  const { rows, cursors } = await readComments(eng, channel, slots);
  return { rows, owners, seen: readIds, postLimit: POSTS_STEP, cursors, exhausted };
}

/** The next POSTS_STEP older posts of every account, with their comments, added to the feed. */
export async function loadOlderPosts(eng: EngagementApi, channel: "facebook" | "instagram", feed: MetaFeed): Promise<MetaFeed> {
  const postLimit = Math.min(feed.postLimit + POSTS_STEP, MAX_POSTS);
  const { slots, exhausted, readIds } = await readSlots(eng, channel, feed.owners, postLimit, new Set(feed.seen));
  const more = await readComments(eng, channel, slots);
  return { ...feed, rows: [...feed.rows, ...more.rows], seen: [...new Set([...feed.seen, ...readIds])], postLimit, cursors: [...feed.cursors, ...more.cursors], exhausted: exhausted || postLimit >= MAX_POSTS };
}

/** The next page of top-level comments on every post that has one. */
export async function loadMoreComments(eng: EngagementApi, channel: "facebook" | "instagram", feed: MetaFeed): Promise<MetaFeed> {
  const pages = await mapBounded(feed.cursors, CONCURRENCY, (c) => eng.comments(c.owner, c.postId, c.cursor));
  const have = new Set(feed.rows.map((r) => r.id));
  const rows = pages.flatMap((page, i) => page.comments.flatMap((c) => fromMeta(channel, feed.cursors[i]!.owner, feed.cursors[i]!.postId, feed.cursors[i]!.postText, c, feed.cursors[i]!.ownerLabel))).filter((r) => !have.has(r.id));
  const cursors = pages.flatMap((page, i) => (page.nextCursor ? [{ ...feed.cursors[i]!, cursor: page.nextCursor }] : []));
  return { ...feed, rows: [...feed.rows, ...rows], cursors };
}
