import { api } from "@/lib/api";

/**
 * Client for `/v1/tiktok/content`: what the connected TikTok account may post (CO-1, peakhour-api). Types mirror the route's answer.
 * Nothing here publishes: the post sheet never calls a publish route while TikTok publishing is off.
 */

export interface TikTokCreatorInfo {
  nickname: string | null;
  avatarUrl: string | null;
  /** What this account may post as, in TikTok's own words (PUBLIC_TO_EVERYONE, ...). The only source of the privacy choices. */
  privacyLevelOptions: string[];
  /** The account has turned comments, Duet or Stitch off in the TikTok app: a post cannot switch them on. */
  commentDisabled: boolean;
  duetDisabled: boolean;
  stitchDisabled: boolean;
  /** Longest video the account may post, in seconds. */
  maxVideoPostDurationSec?: number;
  /** Publishing to TikTok is on. Absent from an older api: treat as not known, and keep the notice. */
  publishing?: boolean;
}

/** The account's counts, as TikTok sent them: a count TikTok did not send is absent, never 0. */
export interface TikTokAccountStats {
  displayName?: string;
  username?: string;
  avatarUrl?: string;
  profileUrl?: string;
  followerCount?: number;
  followingCount?: number;
  likesCount?: number;
  videoCount?: number;
}

/** One recent video with its counts. `createTime` is Unix seconds. */
export interface TikTokVideoStats {
  id: string;
  title?: string;
  createTime?: number;
  coverImageUrl?: string;
  shareUrl?: string;
  viewCount?: number;
  likeCount?: number;
  commentCount?: number;
  shareCount?: number;
}

/** `GET /v1/tiktok/content/insights`. `missingScopes` non-empty: the connection predates these permissions, reconnect to read them. */
export interface TikTokInsights {
  account: TikTokAccountStats | null;
  videos: TikTokVideoStats[];
  /** TikTok has more videos than this one page (or entries were dropped): the list may be cut. Absent from an older api: callers fall back to the page size. */
  hasMore?: boolean;
  /** Entries TikTok returned that the api dropped (no id). Counted only for the previous window's cut check: a dropped entry may be a missing earlier video. */
  dropped?: number;
  missingScopes: string[];
  readAt: string | null;
}

export const tiktokContentApi = {
  creatorInfo: () => api.get<TikTokCreatorInfo>("/v1/tiktok/content/creator-info"),
  insights: () => api.get<TikTokInsights>("/v1/tiktok/content/insights"),
};
