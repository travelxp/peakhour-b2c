import { api } from "@/lib/api";

/**
 * Clients for the Content results reads (console redesign a3). Types mirror `peakhour-api/src/v1/services/content/results-read.ts` and
 * `follower-series.ts`. Free: the api calls no model for either.
 *
 *  GET /v1/content/post-results?from&to[&prevFrom&prevTo][&rankBy][&limit]  sales credited to posts, X views, newsletter opens, ranked posts
 *  GET /v1/content/post-results/followers?platform&days                       the follower trend of a page
 */
export interface CreditMoney {
  currency: string;
  /** Major units with the currency's own decimals, as a string. */
  amount: string;
}

export interface SalesCredit {
  orders: number;
  money: CreditMoney[];
}

export interface SalesWeek extends SalesCredit {
  /** Monday (UTC) of the week, YYYY-MM-DD. */
  weekStart: string;
}

export interface RankedPost {
  id: string;
  channel: string;
  title: string;
  publishedAt: string;
  url: string | null;
  views: number | null;
  /** Newsletter only: unique opens (never views). */
  opens: number | null;
  engagement: number | null;
  engagementKind: "engagement" | "clicks";
  linkClicks: number | null;
  sales: SalesCredit | null;
}

export interface ContentResults {
  window: { from: string; to: string };
  /** Null while no order has ever been credited to a post (see `salesReason`). */
  sales: { now: SalesCredit; prev: SalesCredit | null } | null;
  salesReason: "no_credited_orders_yet" | null;
  salesByWeek: SalesWeek[];
  /** Credited sales per channel the tagged post was published to. A channel with none is absent. */
  salesByChannel: Record<string, SalesCredit>;
  /** Leads from content (a lead form on a social app, a buying question in a comment). Null with `leadsReason` when no social account is connected or the read failed. */
  leads: { now: number; prev: number | null; /** This window's leads by the app they came from, 0 included, for every app that counts leads. */ byChannel?: Record<string, number> } | null;
  leadsReason: string;
  /** True when `leads` is null because the read failed, not because no account is connected. Absent on an api that predates it. */
  leadsFailed?: boolean;
  visits: null;
  visitsReason: string;
  x: { views: number | null; prevViews: number | null; measuredPosts: number; posts: number };
  newsletter: { opens: number | null; prevOpens: number | null; clicks: number | null; prevClicks: number | null; issues: number };
  posts: RankedPost[];
  /** More posts were published in the window than the api scans. */
  mayBeCut: boolean;
}

export type FollowerPlatform = "linkedin" | "facebook";

export interface FollowerSeries {
  platform: FollowerPlatform;
  /** Oldest first. */
  points: Array<{ date: string; followers: number }>;
  latest: number | null;
  /** Newest minus oldest in the window; null with fewer than three days stored. */
  change: number | null;
  reason: "no_reads" | "too_few_days" | null;
}

export interface ContentResultsQuery {
  from: string;
  to: string;
  prevFrom?: string | null;
  prevTo?: string | null;
  rankBy?: "engagement" | "sales";
  limit?: number;
}

export const contentResultsApi = {
  read: (q: ContentResultsQuery) => {
    const p = new URLSearchParams({ from: q.from, to: q.to });
    if (q.prevFrom && q.prevTo) {
      p.set("prevFrom", q.prevFrom);
      p.set("prevTo", q.prevTo);
    }
    if (q.rankBy) p.set("rankBy", q.rankBy);
    if (q.limit) p.set("limit", String(q.limit));
    return api.get<ContentResults>(`/v1/content/post-results?${p.toString()}`);
  },
  followers: (platform: FollowerPlatform, days = 90) => api.get<FollowerSeries>(`/v1/content/post-results/followers?platform=${platform}&days=${days}`),
};
