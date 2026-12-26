/**
 * Wire-shape types matching the /v1/scheduler/* REST surface.
 * Mirrors the API responses (camelCase, hex-encoded ObjectIds, ISO dates).
 *
 * Keep aligned with peakhour-api/src/v1/routes/scheduler/index.ts
 * (normalisePlanForApi + normaliseItemForApi).
 */

export type ChannelKey = string;

export type StaggerStrategy = "synchronized" | "rolling" | "smart";

export type ScheduleSourceType = "draft" | "idea" | "social_post" | "ad_hoc";

export type PublishPlanStatus =
  | "draft"
  | "active"
  | "paused"
  | "cancelled"
  | "completed"
  | "failed_all";

export type PublishPlanApprovalState =
  | "draft"
  | "pending_approval"
  | "approved"
  | "rejected"
  | "auto_approved";

export type ScheduledItemStatus =
  | "queued"
  | "awaiting_retry"
  | "ready"
  | "in_flight"
  | "published"
  | "failed"
  | "cancelled"
  | "skipped"
  | "needs_action";

export interface PreflightAudit {
  ranAt: string;
  mode: "live" | "deep";
  band: "needs_work" | "good_fit" | "strong_fit";
  compositeScore?: number;
}

/** A recurring schedule rule (scd_recurring_rules) as served by
 *  GET /v1/scheduler/recurring-rules. Mirrors the API's
 *  normaliseRuleForApi allowlist; only the fields the management page
 *  renders are typed here. */
export type RecurringRuleStatus = "active" | "paused" | "completed" | "expired";
export type RecurringFreq = "daily" | "weekly" | "monthly" | "custom_cron";

export interface RecurringRuleDto {
  _id: string;
  name?: string;
  freq: RecurringFreq;
  interval: number;
  /** 0–6 (Sun–Sat) for weekly rules. */
  weekdays?: number[];
  /** 1–31 for monthly rules. */
  dayOfMonth?: number;
  /** HH:mm local. */
  localTime: string;
  timezone: string;
  effectiveFrom?: string;
  effectiveUntil?: string;
  maxRuns?: number;
  runsSpawned: number;
  runsCompleted: number;
  lastSpawnedAt?: string;
  nextSpawnAt?: string;
  status: RecurringRuleStatus;
  pauseReason?: string;
  /** What the api stamped on the rule: `message` is in plain words. `code` NO_APPROVED_DRAFT means a post time came and nothing approved was waiting. */
  lastSpawnError?: { at: string; code: string; message: string };
  planTemplate?: {
    /** "ai_generated": a new post is written ahead of every repeat (Content Wave 2). */
    sourceType?: "draft" | "ai_generated";
    channels?: { channel: ChannelKey }[];
    titleTemplate?: string;
    /** For an ai_generated rule, `meta.topic` is what each post is about. */
    meta?: { topic?: string };
  };
  createdAt?: string;
  updatedAt?: string;
}

export interface ListRecurringRulesResponse {
  rules: RecurringRuleDto[];
}

export interface PayloadSnapshot {
  text: string;
  hashtags?: string[];
  mediaUrls?: string[];
  firstComment?: string;
  threadParts?: string[];
  channelOptions?: Record<string, unknown>;
  audit?: PreflightAudit;
  snapshotAt: string;
  version: number;
}

export interface SmartTimeMeta {
  tier: "tier1" | "tier2" | "manual";
  adapterVersion: string;
  engineVersion: string;
  /** The adapter prior, in LOCAL hours on the business clock (new rows); older rows carry it as `candidateHoursUtc`. */
  candidateHoursLocal?: number[];
  candidateHoursUtc?: number[];
  chosenHourLocal?: number;
  conflictsResolved?: string[];
}

export interface PlanChannelTarget {
  channel: ChannelKey;
  connectionId?: string;
  preferredLocalTime?: string;
  publishViaReminder: boolean;
}

export interface PublishPlanDto {
  _id: string;
  orgId: string;
  businessId: string;
  ownerUserId: string;
  title?: string;
  source: {
    sourceType: ScheduleSourceType;
    sourceRef?: string;
    sourceTextHash: string;
  };
  channels: PlanChannelTarget[];
  staggerStrategy: StaggerStrategy;
  canonicalScheduledAtUtc: string;
  timezone: string;
  approvalState: PublishPlanApprovalState;
  approvalActorUserId?: string;
  approvalActorChannel?: string;
  approvedAt?: string;
  approvalNote?: string;
  status: PublishPlanStatus;
  recurringRuleId?: string;
  recurringRunNumber?: number;
  requestId: string;
  totalCostUsd?: number;
  cancellationReason?: string;
  editLog?: { at: string; action: string; summary?: string }[];
  meta?: Record<string, unknown>;
  createdAt: string;
  updatedAt?: string;
}

export interface ScheduledAttempt {
  startedAt: string;
  endedAt: string;
  outcome:
    | "success"
    | "transient_error"
    | "permanent_error"
    | "rate_limited";
  durationMs: number;
  providerHttpStatus?: number;
  errorCode?: string;
  errorMessage?: string;
}

export interface ScheduledItemDto {
  _id: string;
  orgId: string;
  businessId: string;
  planId: string;
  channel: ChannelKey;
  connectionId: string;
  status: ScheduledItemStatus;
  scheduledAtUtc: string;
  audienceTimezone: string;
  payload: PayloadSnapshot;
  attempts?: ScheduledAttempt[];
  attemptsCount: number;
  payloadStale: boolean;
  publishViaReminder: boolean;
  priority: "low" | "normal" | "high";
  smartTime?: SmartTimeMeta;
  externalId?: string;
  externalUrl?: string;
  /** How the first comment went, once the post was live (never changes the post's own status). */
  firstCommentStatus?: "posted" | "failed" | "skipped";
  firstCommentReason?: string;
  publishedAt?: string;
  /** What the destination did not take from a post it did publish; absent when it took everything. */
  notTaken?: Array<{ part: string; reason: string; wanted?: string; used?: string }>;
  terminatedAt?: string;
  cancellationReason?: string;
  nextAttemptAt?: string;
  socialPostId?: string;
  /** TikTok only: published, but TikTok has not given the link yet. */
  linkPending?: boolean;
  createdAt: string;
  updatedAt?: string;
}

// ── Request bodies ───────────────────────────────────────────

export interface CommitPlanRequest {
  title?: string;
  source: {
    sourceType: ScheduleSourceType;
    sourceRef?: string;
    sourceTextHash: string;
  };
  channels: {
    channel: ChannelKey;
    connectionId?: string;
    preferredLocalTime?: string;
    publishViaReminder?: boolean;
    payload: {
      text: string;
      hashtags?: string[];
      mediaUrls?: string[];
      firstComment?: string;
      threadParts?: string[];
      channelOptions?: Record<string, unknown>;
      audit?: PreflightAudit;
    };
  }[];
  staggerStrategy?: StaggerStrategy;
  canonicalScheduledAtUtc: string;
  timezone: string;
  autoApprove?: boolean;
  meta?: Record<string, unknown>;
}

export interface CommitPlanResponse {
  planId: string;
  scheduledItemIds: string[];
  requestId: string;
  resolvedTimes: { channel: ChannelKey; scheduledAtUtc: string }[];
}

export interface PreviewTimeRequest {
  channels: { channel: ChannelKey; preferredLocalTime?: string }[];
  staggerStrategy?: StaggerStrategy;
  canonicalScheduledAtUtc: string;
  timezone: string;
}

export interface PreviewTimeResponse {
  resolvedTimes: {
    channel: ChannelKey;
    scheduledAtUtc: string | null;
    audit: string[];
  }[];
  /** Present when the preview includes LinkedIn and the business has an
   *  approved/applied `posting_cadence` adjustment from the weekly
   *  optimizer (G3) — surfaced so cadence guidance steers scheduling. */
  cadenceAdjustment?: { summary: string; expectedEffect: string };
}

export interface ListPlansResponse {
  plans: PublishPlanDto[];
  nextCursor: string | null;
}

export interface ListItemsResponse {
  items: ScheduledItemDto[];
}

export interface PlanDetailResponse {
  plan: PublishPlanDto;
  items: ScheduledItemDto[];
}

export interface SchedulerEntitlementsResponse {
  plan: string;
  planVersion: number;
  schedulerFeatures: {
    recurring: boolean;
    bundles: boolean;
    autoApprove: boolean;
    bulkCsv: boolean;
  };
  schedulerLimits: {
    maxScheduledItems?: number;
    maxScheduleHorizonDays?: number;
    maxScheduleBundleSize?: number;
  };
  /**
   * Which allowlist-gated publish destinations THIS BUSINESS may use.
   *
   * ⚠️PER-BUSINESS, unlike everything else on this response, which is a plan
   * fact about the org — which is why the server sends `Vary` on it.
   *
   * ⚠️AND THE CLIENT CACHE IS *NOT* KEYED ON THE BUSINESS. `useSchedulerEntitlements`
   * uses the unscoped key `["scheduler:entitlements"]`; what actually keeps one
   * business's gate list out of another's composer is `switchBusiness` calling
   * `queryClient.clear()`. Said plainly because the previous version of this
   * comment claimed the key was scoped — and a comment asserting a guarantee
   * the code does not implement is an invitation to narrow that `clear()`.
   *
   * ⚠️AND IT IS FOR RENDERING, NOT AUTHORISATION. `commitPlan` asks the same
   * question again, so a surface that ignores this list gets a 403 rather than
   * a post on a merchant's public listing. Absent when the API predates the
   * field — treat that as "nothing gated is enabled", which hides the
   * affordance rather than offering one the server would refuse.
   */
  gatedChannels?: { enabled: string[]; all: string[] };
}
