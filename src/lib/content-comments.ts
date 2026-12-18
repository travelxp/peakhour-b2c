import type { LinkedInInteraction } from "@/lib/api/linkedin-content";
import type { XMention } from "@/lib/api/x";
import type { MetaComment } from "@/lib/api/meta-engagement";
import { categoryOf, type CommentCategory } from "@/lib/comment-category";
import { ApiError } from "@/lib/api";
import { reconnectHref } from "@/lib/integrations-connect";

/**
 * The pure half of Content > Comments, the one queue across LinkedIn, Instagram, Facebook and X (Console redesign, MAP content-comments).
 * One row shape for every channel, so the list and the detail do not care where a comment came from.
 */

export type CommentChannel = "linkedin" | "instagram" | "facebook" | "x";
export const COMMENT_CHANNELS: readonly CommentChannel[] = ["linkedin", "instagram", "facebook", "x"];

export interface CommentRow {
  /** Unique across channels: `${channel}:${id}`. */
  key: string;
  channel: CommentChannel;
  id: string;
  author: string;
  text: string;
  /** What the comment is on, in a few words (a post's first line). */
  on: string;
  at: string;
  /** Needs a reply from the merchant. */
  open: boolean;
  /** A buying question or a complaint, by `lib/comment-category`; null when it is neither. */
  category: CommentCategory | null;
  /** Facebook and Instagram only: the Page or account the comment is on, by name. */
  ownerLabel?: string;
  /** Facebook and Instagram only: set when this row is a reply, the id of the comment it answers. */
  parentId?: string;
  /** Facebook and Instagram only: how many replies are already under it (decides whether it still needs one). */
  replyCount?: number;
  /** Facebook and Instagram only: set while Meta has more replies than the queue has loaded. */
  repliesCursor?: string | null;
  /** Facebook and Instagram only: the comment on the app itself. */
  permalink?: string;
  /** Facebook and Instagram only: the comment is hidden from the public. */
  hidden?: boolean;
  /** Facebook and Instagram only: what Meta allows this Page to do with the comment. */
  canHide?: boolean;
  canRemove?: boolean;
  /** Facebook and Instagram only: the post the comment is on, for "Show post" (its words and its link; the api gives no picture or reach). */
  post?: { text?: string; link?: string };
  /** Where the reply goes. */
  target: { owner?: string; postId?: string; commentId?: string; postUrn?: string; commentUrn?: string; tweetId?: string };
}

export function fromLinkedIn(i: LinkedInInteraction): CommentRow | null {
  if (i.kind !== "comment" && i.kind !== "mention") return null;
  return {
    key: `linkedin:${i.id}`,
    channel: "linkedin",
    id: i.id,
    author: i.actorProfile?.displayName ?? "A LinkedIn member",
    // after LinkedIn's 48 hour cap the member's words are gone: say so, never an empty bubble
    text: i.redacted || !i.text ? "The words are no longer kept (LinkedIn's 48-hour limit)." : i.text,
    on: "your LinkedIn post",
    at: i.occurredAt ?? i.receivedAt,
    open: i.status === "needs_reply" || i.status === "new",
    category: categoryOf(i.redacted || !i.text ? "" : i.text),
    target: { postUrn: i.parentPostUrn, commentUrn: i.parentCommentUrn ?? i.interactionUrn },
  };
}

export function fromX(m: XMention): CommentRow {
  return {
    key: `x:${m.id}`,
    channel: "x",
    id: m.id,
    author: m.author.name ?? (m.author.handle ? `@${m.author.handle}` : "Someone on X"),
    text: m.text,
    on: "your X post",
    at: m.mentionedAt,
    open: m.readAt === null,
    category: categoryOf(m.text, m.sentiment),
    target: { tweetId: m.externalId },
  };
}

/** A top-level comment's row, then a row for each reply under it. Replies are rows too, so Hide, Unhide and Delete work on them. */
export function fromMeta(channel: "facebook" | "instagram", owner: string, postId: string, postText: string | undefined, c: MetaComment, ownerLabel?: string): CommentRow[] {
  const on = postText?.trim() ? postText.trim().split("\n")[0]!.slice(0, 60) : "a post";
  const one = (m: MetaComment, parent?: MetaComment): CommentRow => ({
    key: `${channel}:${m.id}`,
    channel,
    id: m.id,
    author: m.authorName ?? "Someone",
    text: m.text,
    on: parent ? `a reply to ${parent.authorName ?? "someone"} on ${on}` : on,
    at: m.createdTime,
    // a comment with replies already under it has been answered by someone; a reply itself never waits
    open: !parent && metaOpen(m.isHidden, m.replies.length),
    category: categoryOf(m.text),
    ownerLabel,
    parentId: parent?.id,
    replyCount: parent ? 0 : m.replies.length,
    repliesCursor: m.repliesCursor,
    permalink: m.permalink,
    hidden: m.isHidden,
    canHide: m.isHidden || m.canHide,
    canRemove: m.canRemove,
    ...(postText?.trim() ? { post: { text: postText.trim() } } : {}),
    target: { owner, postId, commentId: m.id },
  });
  return [one(c), ...c.replies.map((r) => one(r, c))];
}

const metaOpen = (hidden: boolean, replies: number) => !hidden && replies === 0;

/** The permission each app's Hide, Unhide and Delete actions run on, named once so a reviewer sees it where the actions are (in a small note beside them, never in the reply area). */
export const MODERATION_PERMISSION = {
  facebook: "pages_manage_engagement",
  instagram: "instagram_manage_comments",
} as const;

/** The queue with one comment's hidden state set. A hidden comment no longer waits for a reply. Other rows are untouched. */
export function setRowHidden(rows: readonly CommentRow[], id: string, hidden: boolean): CommentRow[] {
  // a Facebook or Instagram row knows its own reply count, so un-hiding it gives back exactly the state it had
  return rows.map((r) => {
    if (r.id !== id) return r;
    const open = r.replyCount === undefined ? (hidden ? false : r.open) : !r.parentId && metaOpen(hidden, r.replyCount);
    return { ...r, hidden, open };
  });
}

/** The queue without one deleted comment and, with it, the replies under it. */
export function dropRow(rows: readonly CommentRow[], id: string): CommentRow[] {
  return rows.filter((r) => r.id !== id && r.parentId !== id);
}

export type CommentFilter = "all" | CommentChannel | CommentCategory;

/** One loaded source: its rows, or the reason it did not load. A failed source has NO count, shown as "?". */
export interface SourceState {
  channel: CommentChannel;
  status: "loading" | "ok" | "error";
  rows: CommentRow[];
  /** The channel's login has expired (the api's 409 NEEDS_REAUTH): a retry cannot help, only reconnecting does. */
  reauth?: boolean;
}

/** ★409 NEEDS_REAUTH IS A DEAD LOGIN, NOT A HICCUP: the same read fails until the merchant reconnects. */
export function needsReauth(err: unknown): boolean {
  return err instanceof ApiError && err.code === "NEEDS_REAUTH";
}

const REAUTH_PROVIDER: Partial<Record<CommentChannel, string>> = { facebook: "facebook_pages", instagram: "instagram", linkedin: "linkedin_content" };

/** What to say, and where to reconnect, for a channel whose login has expired; the link returns to `returnTo`. */
export function reauthNotice(channel: CommentChannel, name: string, returnTo = "/dashboard/content/comments"): { title: string; text: string; label: string; href: string } {
  return {
    title: `Your ${name} login has expired`,
    text: `${name} comments are not shown, and they are not counted here, until you reconnect ${name}. Your other channels are not affected.`,
    label: `Reconnect ${name}`,
    href: reconnectHref(returnTo, REAUTH_PROVIDER[channel]),
  };
}

/** The chip count for a filter: a number, "?" when a source behind it failed, "…" while it loads. */
export function chipCount(sources: readonly SourceState[], filter: CommentFilter): string {
  const byCategory = isCategory(filter);
  const of = filter === "all" || byCategory ? sources : sources.filter((s) => s.channel === filter);
  // a source that failed hides comments of any kind, so every count it could be part of is "?"
  if (of.some((s) => s.status === "error")) return "?";
  if (of.some((s) => s.status === "loading")) return "…";
  return String(of.reduce((n, s) => n + s.rows.filter((r) => r.open && (!byCategory || r.category === filter)).length, 0));
}

/** The rows for a filter, open ones first and newest first inside each group. */
export function visibleComments(sources: readonly SourceState[], filter: CommentFilter): CommentRow[] {
  const rows = sources.filter((s) => filter === "all" || isCategory(filter) || s.channel === filter).flatMap((s) => s.rows).filter((r) => !isCategory(filter) || r.category === filter);
  return [...rows].sort((a, b) => Number(b.open) - Number(a.open) || b.at.localeCompare(a.at));
}

const isCategory = (v: unknown): v is CommentCategory => v === "buying" || v === "complaint";

export function filterOf(raw: string | null | undefined): CommentFilter {
  if (isCategory(raw)) return raw;
  return (COMMENT_CHANNELS as readonly string[]).includes(raw ?? "") ? (raw as CommentChannel) : "all";
}

/** More replies under one comment: appended as rows, with the new cursor (null when Meta has no more). */
export function addReplies(rows: readonly CommentRow[], parentId: string, more: readonly CommentRow[], cursor: string | null): CommentRow[] {
  const have = new Set(rows.map((r) => r.id));
  return rows
    .map((r) => (r.id === parentId ? { ...r, repliesCursor: cursor, replyCount: (r.replyCount ?? 0) + more.length } : r))
    .concat(more.filter((r) => !have.has(r.id)));
}

/** A reply went out under this comment: it no longer waits for one, and the queue is not reloaded to show it. */
export function setRowAnswered(rows: readonly CommentRow[], id: string): CommentRow[] {
  return rows.map((r) => (r.id === id ? { ...r, open: false, replyCount: r.replyCount === undefined ? undefined : r.replyCount + 1 } : r));
}
