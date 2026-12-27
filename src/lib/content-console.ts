import { fmtNum } from "./number-format";
import type { ConsolePrice } from "@/components/console/price";
import type { ActionCost } from "@/lib/action-cost";
import type { LinkedInFeedPost } from "@/lib/api/linkedin-content";

/**
 * Pure helpers behind the redesigned Content pages (Console redesign, lane L3). No React, so they are unit tested.
 */

/** A rate-card cost as the price a Console button shows. Undefined while loading or unknown: no figure, never a guess. */
export function consolePriceOf(cost: ActionCost): ConsolePrice | undefined {
  if (cost.state === "free") return 0;
  if (cost.state === "priced") return cost.upTo ? { upTo: cost.peaks } : cost.peaks;
  return undefined;
}

/** Whole-number figure for a tile: 212,400 becomes "212k" above 100,000, otherwise grouped digits. */
export function figure(n: number): string {
  return fmtNum(n, { notation: n >= 100_000 ? "compact" : "standard", maximumFractionDigits: 1 });
}

/** Inclusive UTC day range test for an ISO timestamp. */
export function inDayRange(iso: string | null | undefined, from: string, to: string): boolean {
  if (!iso) return false;
  const day = iso.slice(0, 10);
  return day >= from && day <= to;
}

export interface LinkedInWindowSums {
  views: number;
  engagements: number;
  posts: number;
}

/** Sum the impressions and engagements of LinkedIn posts published inside a window. Deleted posts are left out. */
export function linkedInWindowSums(posts: readonly LinkedInFeedPost[], from: string, to: string): LinkedInWindowSums {
  let views = 0;
  let engagements = 0;
  let n = 0;
  for (const p of posts) {
    if (p.deletedFromLinkedIn || !inDayRange(p.publishedAt, from, to)) continue;
    n += 1;
    views += p.performance.impressions;
    engagements += p.performance.likes + p.performance.comments + p.performance.shares + p.performance.clicks;
  }
  return { views, engagements, posts: n };
}

/** True when a feed that was cut at its page size may not reach back to `from`: the oldest post is still inside the window. */
export function feedMayBeCut(posts: readonly LinkedInFeedPost[], hasMore: boolean, from: string): boolean {
  if (!hasMore || posts.length === 0) return false;
  const oldest = posts[posts.length - 1]?.publishedAt;
  return !!oldest && oldest.slice(0, 10) >= from;
}

/** The most videos `GET /v1/tiktok/content/insights` returns (the api's TIKTOK_VIDEO_LIST_MAX, one fixed page, no way to ask for more). */
export const TIKTOK_VIDEO_LIST_MAX = 20;

/**
 * True when the video list may be cut: the api says there are more (`hasMore`), or, from an older api that does not say, the list is FULL (a short list is complete);
 * AND its oldest video is still inside the window (`>= from`), so earlier ones may be missing. A short complete list simply has no earlier videos: its earlier figure is 0.
 */
export function videosMayBeCut(createTimes: ReadonlyArray<number | null | undefined>, from: string, hasMore?: boolean): boolean {
  if (hasMore === false) return false;
  if (hasMore === undefined && createTimes.length < TIKTOK_VIDEO_LIST_MAX) return false;
  const known = createTimes.filter((t): t is number => typeof t === "number" && t > 0);
  // a full list (or TikTok saying there is more) with no known post time: the window may be cut
  if (known.length === 0) return true;
  return new Date(Math.min(...known) * 1000).toISOString().slice(0, 10) >= from;
}

/** Engagement rate as a percentage with one decimal, or null with no views to divide by (never "0%" for no data). */
export function engagementRate(engagements: number | null, views: number | null): number | null {
  if (engagements == null || views == null || views <= 0) return null;
  return Math.round((engagements / views) * 1000) / 10;
}

/** The channel keys the Content pillar reports on, in the order Home and Results list them. */
export const CONTENT_CHANNEL_KEYS = ["linkedin", "instagram", "facebook", "x", "threads", "tiktok", "beehiiv"] as const;
export type ContentChannelKey = (typeof CONTENT_CHANNEL_KEYS)[number];

/** The channel page for each key. */
export const CHANNEL_PAGE: Record<ContentChannelKey, string> = {
  linkedin: "/dashboard/content/linkedin",
  instagram: "/dashboard/content/instagram",
  facebook: "/dashboard/content/facebook",
  x: "/dashboard/content/x",
  threads: "/dashboard/content/threads",
  tiktok: "/dashboard/content/tiktok",
  beehiiv: "/dashboard/content/beehiiv",
};

/** Map the home summary's channel key (a slug such as "facebook-pages") to a Content channel key, or undefined. */
export function contentChannelKey(raw: string): ContentChannelKey | undefined {
  const k = raw.toLowerCase();
  if (k === "facebook-pages" || k === "facebook_pages" || k === "meta_pages") return "facebook";
  if ((CONTENT_CHANNEL_KEYS as readonly string[]).includes(k)) return k as ContentChannelKey;
  if (k === "twitter") return "x";
  if (k === "newsletter") return "beehiiv";
  return undefined;
}
