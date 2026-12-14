import type { LinkedInInteraction } from "@/lib/api/linkedin-content";
import type { XMention } from "@/lib/api/x";
import type { MetaComment } from "@/lib/api/meta-engagement";
import { categoryOf, type CommentCategory } from "@/lib/comment-category";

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
  /** Facebook and Instagram only: the comment is hidden from the public. */
  hidden?: boolean;
  /** Facebook and Instagram only: what Meta allows this Page to do with the comment. */
  canHide?: boolean;
  canRemove?: boolean;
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

export function fromMeta(channel: "facebook" | "instagram", owner: string, postId: string, postText: string | undefined, c: MetaComment): CommentRow {
  return {
    key: `${channel}:${c.id}`,
    channel,
    id: c.id,
    author: c.authorName ?? "Someone",
    text: c.text,
    on: postText?.trim() ? postText.trim().split("\n")[0]!.slice(0, 60) : "a post",
    at: c.createdTime,
    // a comment with replies already under it has been answered by someone
    open: !c.isHidden && c.replies.length === 0,
    category: categoryOf(c.text),
    hidden: c.isHidden,
    canHide: c.isHidden || c.canHide,
    canRemove: c.canRemove,
    target: { owner, postId, commentId: c.id },
  };
}

/** The permission each app's Hide, Unhide and Delete actions run on, named once so a reviewer sees it where the actions are. */
export const MODERATION_PERMISSION = {
  facebook: "pages_manage_engagement",
  instagram: "instagram_manage_comments",
} as const;

/** The queue with one comment's hidden state set. A hidden comment no longer waits for a reply. Other rows are untouched. */
export function setRowHidden(rows: readonly CommentRow[], id: string, hidden: boolean): CommentRow[] {
  return rows.map((r) => (r.id === id ? { ...r, hidden, open: hidden ? false : r.open } : r));
}

/** The queue without one deleted comment. */
export function dropRow(rows: readonly CommentRow[], id: string): CommentRow[] {
  return rows.filter((r) => r.id !== id);
}

export type CommentFilter = "all" | CommentChannel | CommentCategory;

/** One loaded source: its rows, or the reason it did not load. A failed source has NO count, shown as "?". */
export interface SourceState {
  channel: CommentChannel;
  status: "loading" | "ok" | "error";
  rows: CommentRow[];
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
