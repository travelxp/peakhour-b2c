import { api } from "@/lib/api";

/**
 * Client for the channel pages' one read (Content > Channels). Types mirror `peakhour-api/src/v1/services/content/channel-page-read.ts`.
 * Free: the api calls no model. A figure nobody measured is null, never 0.
 *
 *  GET /v1/content/channel-page?channel&from&to[&prevFrom&prevTo][&limit]
 */
export type ChannelPageKey = "linkedin" | "instagram" | "facebook" | "threads" | "x";

export interface PostFigures {
  views: number | null;
  reach: number | null;
  saves: number | null;
  clicks: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
}

export interface CreditMoney {
  currency: string;
  amount: string;
}
export interface SalesCredit {
  orders: number;
  money: CreditMoney[];
}

export type PostTag = "boost" | "best" | "low";

export interface ChannelPost {
  id: string;
  title: string;
  /** The post's own words, cut at 600 characters, for "Reuse". */
  text: string;
  publishedAt: string;
  hasMedia: boolean;
  platformPostId: string | null;
  /** "native": made outside Peakhour, on the platform itself, and read from it. */
  origin: "peakhour" | "native";
  /** Results were read for this post. False: every figure is null. */
  measured: boolean;
  figures: PostFigures;
  /** "not_read_on_x": views are not read for this post made on X outside Peakhour (the choice is off, or it is too old), so the page says so instead of "not read yet"; "views_after_2_days": the choice is on and the post is waiting for its read. */
  figuresNote?: "not_read_on_x" | "views_after_2_days" | null;
  tag: PostTag | null;
  boostWhy: string | null;
  sales: SalesCredit | null;
}

export interface WorkRow {
  kind: "best" | "worst" | "improving" | "declining" | "attention";
  text: string;
  detail: string | null;
}

export interface ChannelPageData {
  channel: ChannelPageKey;
  window: { from: string; to: string };
  numbers: boolean;
  totals: { now: PostFigures; prev: PostFigures | null };
  postCount: number;
  measuredCount: number;
  weekly: Array<{ weekStart: string; views: number | null; prior: number | null }>;
  posts: ChannelPost[];
  totalPosts: number;
  mayBeCut: boolean;
  sales: { now: SalesCredit; prev: SalesCredit | null; everCredited: boolean };
  followers: { latest: number | null; change: number | null } | null;
  whatWorks: WorkRow[];
  boostSupported: boolean;
  boostFailed: boolean;
  nextScheduled: { id: string; at: string } | null;
  /** How reading the posts made outside Peakhour stands for this channel; null on LinkedIn (its own sync lists every Page post). */
  outside: OutsideRead | null;
}

/** ok | failed (`reason` says why) | pending (not read yet) | off (X only: the billed read is not turned on). */
export interface OutsideRead {
  state: "ok" | "failed" | "pending" | "off";
  reason: string | null;
  lastOkAt: string | null;
}

export interface ChannelPageQuery {
  channel: ChannelPageKey;
  from: string;
  to: string;
  prevFrom?: string | null;
  prevTo?: string | null;
}

export const channelPageApi = {
  read: (q: ChannelPageQuery) => {
    const p = new URLSearchParams({ channel: q.channel, from: q.from, to: q.to });
    if (q.prevFrom && q.prevTo) {
      p.set("prevFrom", q.prevFrom);
      p.set("prevTo", q.prevTo);
    }
    return api.get<ChannelPageData>(`/v1/content/channel-page?${p.toString()}`);
  },
};
