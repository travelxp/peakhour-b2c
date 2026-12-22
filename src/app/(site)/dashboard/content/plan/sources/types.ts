/**
 * Trusted-source types — mirrors the row shape returned by
 * `GET /v1/sources/trusted` on peakhour-api.
 *
 * Source of truth for the field set: cnt_trusted_sources.schema.json
 * + the projection in routes/sources/trusted.ts (the listing route
 * strips `rejectionTopicEmbedding` from the response).
 *
 * Intentionally not all schema fields are typed here — only the ones
 * the UI renders or mutates. Adding a new field requires touching this
 * file so a "renamed in schema, forgotten in UI" drift is harder to
 * miss in code review.
 */

export type SourceType =
  | "website"
  | "rss"
  | "x_handle"
  | "instagram_handle"
  | "youtube_channel"
  | "newsletter"
  | "podcast"
  | "uploaded_doc";

export type SourceStatus = "active" | "suggested" | "rejected" | "inactive";

export type SourceOrigin = "user_suggested" | "ai_suggested";

/** What a source is used for: "news" feeds the News tab's group, "own" is the merchant's own words and the people they follow (mig 3140; the api fills it in for older rows). */
export type SourceRole = "news" | "own";

export type FetchFrequency = "hourly" | "daily" | "weekly" | "manual";

export type FetchIssueKind =
  | "not_found"
  | "gone"
  | "no_such_domain"
  | "blocked"
  | "network"
  | "unreadable"
  | "other";

export interface FetchIssueSuggestedFix {
  kind: "replace_handle" | "replace_url";
  value: string;
  /** Merchant-readable reason, shown as "Suggested fix: <reason>". */
  reason: string;
  foundAt?: string;
}

/** Why we can't read a source. Absent or null while the source is healthy. */
export interface FetchIssue {
  kind: FetchIssueKind;
  permanent?: boolean;
  message: string;
  firstSeenAt?: string;
  lastSeenAt?: string;
  notifiedAt?: string | null;
  suggestedFix?: FetchIssueSuggestedFix | null;
}

export interface TrustedSourceMetadata {
  followerCount?: number;
  description?: string;
  domainAuthority?: number;
  avgPostFrequency?: string;
  language?: string;
  region?: string;
}

export interface TrustedSource {
  _id: string;
  orgId: string;
  businessId: string;
  type: SourceType;
  identifier: string;
  displayName: string;
  origin: SourceOrigin;
  status: SourceStatus;
  trustScore: number;
  topicTags?: string[];
  usageCount?: number;
  fetchFrequency: FetchFrequency;
  consecutiveFetchFailures?: number;
  // Date strings come back ISO-formatted from Hono's JSON serializer.
  createdAt?: string;
  updatedAt?: string;
  acceptedAt?: string;
  rejectedAt?: string;
  /** Who turned it down: "user" (the merchant) or "ops" (a Peakhour takedown). Absent on a source that was never turned down. */
  rejectedBy?: "user" | "ops" | null;
  /** The api's answer to "may the merchant bring this back?" (set on a turned-down source, and on a paused one that still carries a turn-down). The page offers no button the api would refuse. */
  canBringBack?: boolean;
  inactivatedAt?: string | null;
  /** "fetch_failing" = we paused it because we could not reach it. */
  inactiveReason?: "fetch_failing" | "user" | null;
  fetchIssue?: FetchIssue | null;
  lastUsedAt?: string;
  lastFetchedAt?: string;
  lastSuccessfulFetchAt?: string;
  nextFetchDue?: string;
  rejectionReason?: string;
  suggestedReason?: string;
  metadata?: TrustedSourceMetadata;
  /** The group it sits in (the api names it for every row, from sourceRole or the type). */
  role?: SourceRole;
  /** False when Peakhour has no reader for this kind of source yet (Instagram, YouTube, newsletters, podcasts, files): it is saved, not read. Absent from an older api: read as true. */
  readable?: boolean;
}

export interface ListResponse {
  rows: TrustedSource[];
  total: number;
}

export interface CreateSourceInput {
  type: SourceType;
  identifier: string;
  displayName: string;
  fetchFrequency?: FetchFrequency;
  metadata?: TrustedSourceMetadata;
  sourceRole?: SourceRole;
  /**
   * Lifecycle the row should land in. Defaults to "active" — the
   * Manual / Bulk / OPML tabs omit this entirely so they continue to
   * post user-curated rows that join the active pool immediately.
   * The "From competitor" tab passes "suggested" so AI-recommended
   * rows land in the Suggested tab for review-before-activation.
   */
  as?: "active" | "suggested";
  /**
   * One-sentence relevance pitch from an AI recommender. Honored
   * server-side only when `as: "suggested"`; ignored otherwise.
   */
  suggestedReason?: string;
  /**
   * AI confidence (0..1). Honored server-side only when `as:
   * "suggested"` — overrides the default 0.5 trustScore on suggested
   * writes. Ignored on user-curated writes.
   */
  trustScore?: number;
}

/**
 * Result row from `POST /v1/sources/recommend-from-competitor`. The
 * recommender returns CreateSourceInput-compatible fields plus the
 * extra display metadata (reason, confidence) the UI surfaces during
 * preview. When the operator commits, the reason flows into
 * `suggestedReason` and confidence flows into `trustScore`.
 */
export interface RecommendedSource {
  type: Exclude<SourceType, "uploaded_doc">;
  identifier: string;
  displayName: string;
  fetchFrequency: FetchFrequency;
  reason: string;
  confidence: number;
}

export interface CompetitorRecommendations {
  recommendations: RecommendedSource[];
  competitorSummary: string;
}

export interface PatchSourceInput {
  status?: "active" | "inactive" | "rejected";
  rejectionReason?: string;
  displayName?: string;
  fetchFrequency?: FetchFrequency;
  sourceRole?: SourceRole;
  metadata?: TrustedSourceMetadata;
}
