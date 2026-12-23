import { useRef } from "react";
import { keepPreviousData, useInfiniteQuery, useMutation, queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError, newActionKey } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { forgetPendingPlan, rememberPendingPlan } from "@/lib/growth-v2-pending";
import { CREDITS_KEY } from "@/hooks/use-credits";
import { GROWTH_V2_RULES_STALE_MS, growthV2RulesKey, growthV2RulesRetry } from "@/lib/growth-v2-rules-options";
import { isDraftingNewType, newTypeRefetchInterval } from "@/lib/growth-v2-firstrun";
import { seriesFromHome, type HomeSeries, type PacingSeries } from "@/lib/growth-v2-series";

/**
 * Growth Engine v2 client (plan 2.10): the six screens' read APIs.
 *
 * ★A MIRROR, NOT A DESIGN. The types below are copied from
 * `peakhour-api/src/v1/routes/growth/v2/types.ts` (S2 owns that file; U0 owns
 * this one). A change to a screen's shape is a change to the plan's contract
 * first, then to both files, never to this one alone.
 *
 * ★EVERY FIGURE IS `{ value } | { absent: reason }`. A screen renders the
 * reason. It never turns an absent figure into a 0, because absent is not zero
 * and a reader cannot tell "we did not measure" from "it was nothing".
 *
 * ★UNTIL THE H LANES LAND, THE ROUTES ANSWER 501 `NOT_BUILT`. Each hook below
 * then hands back the prototype's sample data, flagged `preview: true`, and the
 * screen says so on a banner. A fixture is never returned for any other error:
 * a 500 or a 403 must reach the merchant as an error, not as someone else's
 * numbers.
 */

// -- Shared (mirror of types.ts) ---------------------------------------------

export type Figure = { value: number } | { absent: string };

/** A figure in a currency. */
/** `leftOut` on a value: PART of the figure is missing (spend in those currencies has no exchange rate yet). */
export type Money = { value: number; currency: string; leftOut?: string[] } | { absent: string };

export type AdPlatform = "linkedin" | "google_ads" | "meta" | "x" | "tiktok";
export type AutonomyLevel = 0 | 1 | 2 | 3;

/** The code every unbuilt v2 route answers 501 with. */
export const NOT_BUILT = "NOT_BUILT";
export interface NotBuiltDetails {
  /** The plan row that builds this route, e.g. "H1". */
  row: string;
}

// -- Mandate, as the screens see it (plan 2.1) ---------------------------------

export type OutcomeKind = "sales" | "bookings" | "leads" | "calls" | "store_visits" | "app_installs" | "awareness" | "traffic";
export type OutcomeSource = "orders" | "win_definition" | "gbp_actions" | "ads_conversions" | "app_analytics" | "ads_reach" | "ads_clicks_engaged";

export interface MandateOutcome {
  kind: OutcomeKind;
  source: OutcomeSource;
  focus?: { by: "product_type" | "tag" | "vendor" | "product" | "key_event"; values: string[]; label: string };
  optimizeFor: "count" | "value";
}

export type MandateTarget = { kind: "cost_per_outcome"; value: number } | { kind: "roas"; value: number };

/** One goal of the plan (PL-2), as the screens see it. */
export interface MandateGoalView {
  goalId: string;
  /** PL-3: its name in words (the focus's label, the line, else the kind). */
  label: string;
  /** The playbook line it serves. */
  lineId?: string;
  outcome: MandateOutcome;
  perMonth?: number;
  /** Its fraction of the monthly ceiling. */
  share: number;
  /** `share x monthlyCeiling` while active; 0 for a scheduled or done goal. */
  monthlyBudget: number;
  target: MandateTarget;
  targetSource: "playbook" | "merchant";
  status: "active" | "scheduled" | "done";
  phase?: "awareness" | "conversion" | "retention";
  startsAt?: string;
  endsAt?: string;
  /** PL-3: the campaigns the merchant gave this goal (`platform:platformCampaignId`); absent when none. */
  campaignIds?: string[];
  /** PL-4: its days in words on the business calendar ("Starts 1 Nov", "1 to 31 Dec", "Ended 15 Nov"); shown as it is, never re-formatted. */
  dayWords?: string;
  /** PL-4: the "goal reached its end date" Needs You row about this goal (`goal-ended-<goalId>-<endDay>`). */
  note?: { id: string; title: string; detail: string };
}

/**
 * One of the business's campaigns on the Goals page (PL-3). `assigned` is the merchant's own answer; `trail` the goal of the
 * latest decision that acted on it; `only` the plan's one active goal; `unknown` none, and the engine moves none of its money.
 * `suggested` is shown pre-selected for a campaign no goal names, and applied only when the merchant saves.
 */
export interface GoalCampaignView {
  campaignId: string;
  platform: AdPlatform;
  name: string;
  status: "active" | "paused";
  goalId?: string;
  how: "assigned" | "trail" | "only" | "unknown";
  suggested?: { goalId: string; why: string };
}

/** GM-6: who pressed Start plan (the api's `confirmation.actor`). */
export type ConfirmationActor = { kind: "peakhour_user" } | { kind: "shopify_store_owner"; shop: string; name?: string; email?: string };

export interface MandateView {
  /** PL-2: every goal of the plan, in the plan's order. The Goals page reads these. */
  goals: MandateGoalView[];
  /** The primary goal (the active goal with the largest share): the one the four single-goal fields below describe. */
  goalId: string;
  outcome: MandateOutcome;
  goal?: { perMonth: number };
  currency: string;
  monthlyCeiling: number;
  target: MandateTarget;
  targetSource: "playbook" | "merchant";
  playbook: { id: string; version: number };
  autonomy: {
    level: AutonomyLevel;
    since: string;
    clearedDecisions: number;
    lastDemotion?: { at: string; decisionId: string; reason: string };
  };
  /**
   * How the plan was confirmed: by the link and one-time code (`signed_link_otp`) or by a signed-in person pressing Start plan (`in_app`). GM-6: `actor` says WHO pressed (absent
   * on a plan confirmed before GM-6 and on a link-and-code one): a Peakhour user, or the Shopify store owner, with the store and what Shopify gave for their name and email.
   */
  confirmation: { at: string; via: "signed_link_otp" | "in_app"; renewsAt: string; actor?: ConfirmationActor };
  approvers: string[];
}

// -- Home (H1) ---------------------------------------------------------------------

/** `30d` is the Console default; `28d` is only an old link (the picker reads it as 30d). `custom` carries a `from`..`to` range (see `WindowRange`). */
export type HomeWindowKey = "7d" | "28d" | "30d" | "month" | "90d" | "custom";
/** The two local days (`YYYY-MM-DD`, both inclusive) of a `custom` window. */
export interface WindowRange {
  from: string;
  to: string;
}
export type HomeCompare = "holdout" | "last_period";

/** A figure a rule returns (api `RuleFigure`): the value, the sentences that say where it came from, and whether it is a documented starting default. */
export interface RuleFigure<T = number> {
  value: T;
  basis: string[];
  default: boolean;
}

/**
 * `GET /v1/growth/v2/home/rules`: the numbers behind the automatic actions, for THIS business (GH-home-api). `pause` is absent with the reason when the goal has no cost per result to
 * judge (a goal on return, or one whose reach is not reported). Every amount is in `currency`, per one result.
 */
export interface RulesBasis {
  /** How many running campaigns of the goal the sweep judges. */
  campaignCount: number;
  /** The judged campaign with the lowest results per day; the figures are its own. */
  slowest: { name: string; resultsPerDay: number };
}

/** One active goal's rules. `pause` is `{ absent }` with the reason when the sweep would not judge anything for it (level 0, a goal on return, awareness, nothing judged yet). */
export interface GoalRules {
  goalId: string;
  label: string;
  primary: boolean;
  goalKind: OutcomeKind;
  pause: { minSpend: RuleFigure; lookbackDays: RuleFigure; tolerance: RuleFigure; daysToMinSpend: number | null; basedOn: RulesBasis } | { absent: string };
  test: { minDays: RuleFigure; minResultsPerArm: RuleFigure; measure: RuleFigure<"results" | "clicks">; nearerMeasure: boolean; daysToEnough: number | null; basedOn?: RulesBasis };
}

export interface HomeRulesResponse {
  currency: string;
  /** The autonomy level Peakhour runs at (0 watch only .. 3 on its own). */
  level: AutonomyLevel;
  /** One entry per active goal, in the plan's order. */
  goals: GoalRules[];
}

export interface HomeKpi {
  key: string;
  label: string;
  figure: Figure;
  /**
   * Change against the prior period, as a fraction; absent when there is no prior. With `compare=holdout` only the
   * outcomes KPI carries one (the ads' effect over the scaled holdout).
   */
  change?: Figure;
  /** Eight weekly points ending at the window's close, oldest first. A week that could not be read is absent. */
  spark?: Figure[];
  /** `outcomes` only, and only when asked (`series: "prior"`): the same eight weeks one window length earlier, to draw the dashed prior line by position. */
  priorSpark?: Figure[];
}

/** One week of the lift chart. */
export interface HomeLiftWeek {
  weekStart: string;
  withAds: number;
  holdout: number;
  low?: number;
  high?: number;
}

export interface HomeSpendPoint {
  day: number;
  spend: number;
}

export type FeedRanMode = "alone" | "approved" | "waiting";
export type HomeFeedKind = "budget" | "pause" | "creative" | "blocked" | "change" | "check";

/** One goal of the plan on Home (PL-2). */
export interface HomeGoal {
  goalId: string;
  label: string;
  kind: OutcomeKind;
  status: "active" | "scheduled";
  share: number;
  monthlyBudget: Money;
  target: MandateTarget;
  perMonth?: number;
  /** Its outcomes this calendar month so far. */
  soFar: Figure;
  /** The goal the headline describes. */
  primary: boolean;
}

/** GH-LIMITS: the limits of the plan as Growth home shows them (mirror of `HomeLimits` in the api's `routes/growth/v2/types.ts`). Every amount is in the plan currency. */
export interface HomeLimits {
  ceiling: Money;
  /** `ceiling x planFraction`: the engine plans to it and stops raising at it. */
  plannedCeiling: Money;
  planFraction: number;
  /** The month's PROJECTED spend over the ceiling. */
  fraction: number;
  state: "ok" | "stop_raising" | "full";
  projectedMonth: Money;
  /** The most the engine commits to in one day; `source: "default"` is the documented starting rule (its `basis` says it). */
  dailyCap: { amount: Money; source: "default" | "owner"; basis: string[] };
  committedDaily: Money;
  spend: {
    peakhour: Money;
    /** What the ad accounts spent beyond Peakhour's campaigns; absent (never 0) when no channel's account could be read. */
    outside: Money;
    /** ESTIMATED from the running campaigns' daily budgets. */
    today: { amount: Money; estimated: true };
    soFar: Money;
    /** Channels whose account spend is not in `outside`. */
    notCounted: Array<{ platform: string; reason: "unsupported" | "no_reading_yet"; note: string }>;
  };
  businessType: { value: BusinessType; basis: string[]; default: boolean };
  /** A ceiling Peakhour proposes from the business's own history; never applied by itself. */
  ceilingProposal?: { amount: Money; basis: string[]; proposedAt: string };
}

/** GH-D1: one "Do next" item (mirror of `DoNextItem`). Already ranked by `score`; at most five. */
export interface DoNextItem {
  id: string;
  kind: "approval" | "deadline" | "fix" | "idea";
  title: string;
  /** One plain sentence with the numbers. */
  why: string;
  valueAtStake: { amount: number; currency: string; basis: string } | null;
  deadline: string | null;
  target: { type: "decision" | "stock" | "tracking" | "plan"; id?: string };
  score: number;
}

export interface HomeResponse {
  /** The window the figures cover, on the business clock; `to` is exclusive. */
  window: { key: HomeWindowKey; from: string; to: string; days: number; compare: HomeCompare };
  outcome: { kind: OutcomeKind; label: string; optimizeFor: "count" | "value" };
  /** Absent when the merchant set no goal. Always the calendar month; `paceVsGoal` is projected month-end over `perMonth` (1 = on pace). */
  goal?: { perMonth: number; soFar: Figure; projected: Figure; paceVsGoal: Figure };
  efficiency: {
    metric: "cost_per_outcome" | "roas";
    you: Figure;
    target: Figure;
    industry: Figure;
    /** What `you` is made of: spend over ALL the outcomes counted, not only those the ads caused. */
    basis: string;
  };
  /** Holdout lift (plan 2.6): the latest reading. */
  lift: {
    liftPct: Figure;
    confidence: Figure;
    windowDays: number;
    weeks?: HomeLiftWeek[];
    weeklyGoal?: number;
  };
  kpis: HomeKpi[];
  /**
   * "Sales from ads": the value of the paid orders our attribution credited to the ad channels that spent, read from the orders (credited,
   * not caused). Absent with the reason when it cannot be read, never 0 for "could not tell". Optional so a page still reads an older api.
   */
  salesFromAds?: { value: Money; orders: Figure; change: Figure; basis: string };
  pacing: {
    spentThisMonth: Money;
    monthlyCeiling: Money;
    daysLeft: number;
    /** GH-LIMITS: absent when it could not be read (an older api, or a failed read); the figures above stand. */
    limits?: HomeLimits;
    series?: { daysInMonth: number; points: HomeSpendPoint[]; ideal: HomeSpendPoint[]; missingDays: number[] };
  };
  waterfall: Array<{ key: string; label: string; figure: Figure }>;
  /** What the drivers are, or why there are none. */
  waterfallBasis: { basis: string } | { absent: string };
  funnel: { stages: Array<{ key: string; label: string; figure: Figure }>; basis: string };
  feed: Array<{ at: string; kind: HomeFeedKind; title: string; detail?: string; decisionId?: string; /** How the decision behind the row ran, from its own fields; absent when there is none or the api is unsure. */ ranMode?: FeedRanMode }>;
  /** PL-2: every active or scheduled goal with this month's outcomes, and their total (absent with the reason when they count different things). */
  goals: { items: HomeGoal[]; monthSoFar: Figure };
  /** GH-D1: what to do first, ranked (at most 5). Optional so a page still reads an older api. */
  doNext?: DoNextItem[];
}

// -- Decisions (H2 reads, C5 acts) ------------------------------------------------------

export type DecisionKind =
  | "budget_move"
  | "budget_raise"
  | "bid_strategy"
  | "creative_approval"
  | "campaign_launch"
  | "campaign_pause"
  | "playbook_upgrade"
  | "autonomy_change"
  | "mandate_change"
  | "channel_add"
  /** An optimizer proposal that changes no platform setting: never spends. */
  | "content_adjustment"
  /** GH-C: a test resolved `held`: keep the winning version and end the loser. A person decides it below L3. */
  | "experiment_winner";

export type DecisionStatus =
  | "proposed"
  | "approved"
  | "applied"
  | "held"
  | "rejected"
  | "expired"
  | "superseded"
  | "reverted"
  | "failed";

export interface EngineOpView {
  platform: AdPlatform;
  campaignRef: string;
  op:
    | "set_daily_budget"
    | "set_status"
    | "set_bid_strategy"
    | "set_target"
    | "attach_creative"
    | "detach_creative"
    | "set_geo_exclusions"
    | "set_geo_inclusions"
    /** GG-1c: the engine starts a campaign; `to` is the keyed launch spec (name, goal, daily budget, currency, ...). */
    | "create_campaign";
  from?: unknown;
  to: unknown;
}

/** An op with the sentence the api wrote for it: the campaign by name, the change in words. */
export interface DescribedOpView extends EngineOpView {
  description: string;
}

export type DecisionMetric = "outcomes" | "value" | "cost_per_outcome" | "roas";

/** One later step of a governed move: scheduled, applied (with when) or cancelled. */
export interface DecisionStepView {
  op: DescribedOpView;
  dueAt: string;
  status: "scheduled" | "applied" | "cancelled";
  appliedAt?: string;
}

export interface DecisionView {
  id: string;
  kind: DecisionKind;
  /** PL-2: the plan goal it acts for (`MandateView.goals[].goalId`); absent on a plan-wide kind and on one from before goals. */
  goalId?: string;
  source: { engine: string; refId?: string };
  title: string;
  summary: string;
  ops: DescribedOpView[];
  /**
   * MR-F3: for a campaign launch, which ad account it runs in and why, or (`required`) the accounts to pick from: approving
   * without a pick is refused by the api.
   */
  adAccount?: {
    required: boolean;
    accountId?: string;
    /** "Name (act_…1234)". */
    label?: string;
    /** "Matches market India", "Your default ad account". */
    reason?: string;
    /** "Billed in USD; your plan's budget is in INR". Information, shown neutral: never a warning or a block. */
    currencyNote?: string;
    options?: Array<{ id: string; label: string; currency?: string }>;
  };
  impact?: { metric: DecisionMetric; low: number; high: number; confidence: number; horizonDays: number };
  council?: {
    strategist: { model: string; text: string };
    critic: { model: string; text: string };
    chair: { text: string };
    risk: { checks: Array<{ key: string; pass: boolean; detail: string }> };
  };
  tripwire?: { metric: DecisionMetric; op: "gt" | "lt"; threshold: number; checkBy: string; onTrip: "reverse" | "notify" };
  needsPerson: boolean;
  status: DecisionStatus;
  expiresAt?: string;
  decidedBy?: { via: "inapp" | "whatsapp"; at: string; /** The person who answered, when they have a name on record. */ name?: string };
  /** True on a `held` decision the engine sent back because it could not be applied; a person's Not now does not carry it. */
  sentBack?: boolean;
  /** The end of the undo window; absent unless the decision is applied with an action still undoable. */
  undoUntil?: string;
  /** `whatsapp` is set only when a message went out. */
  delivery: { inAppAt?: string; whatsapp?: { template: string; sentAt: string } };
  steps?: DecisionStepView[];
  createdAt: string;
}

/** The api's bounds on an Ask Peakhour Summit question (`zCouncilRequest`: 10 to `QUESTION_MAX` characters once trimmed). */
export const SUMMIT_QUESTION_MIN = 10;
export const SUMMIT_QUESTION_MAX = 2000;

/** The seats of one review, as a decision card shows them. */
export type SummitCouncil = NonNullable<DecisionView["council"]>;

/**
 * What `POST /v1/growth/v2/council` answers when a session met (SUM-5). `charged` says whether this answer raised the charge: false for a
 * decline that came before any seat ran. A session that could not meet is an error (503 `COUNCIL_UNAVAILABLE`), not one of these.
 */
export type SummitAskResponse =
  | { status: "recorded"; charged: boolean; experimentId: string; decisionId?: string; council: SummitCouncil; recommendation: string }
  /** The review met and recommends nothing (`council` is absent when the decline came before any seat ran). */
  | { status: "declined"; charged: boolean; reason: string; council?: SummitCouncil }
  /** The review met but the suggestion could not be saved. */
  | { status: "not_recorded"; charged: boolean; council: SummitCouncil; recommendation: string };

/** A guardrail block, one per (guardrail, channel): something the engine was stopped from doing. */
export interface GuardrailBlockView {
  id: string;
  code: string;
  platform: AdPlatform;
  title: string;
  message: string;
  count: number;
  lastAt: string;
}

/**
 * `waiting`, `approved`, `not_now` and `by_peakhour` are the four tabs of the Decisions screen (one queue model: every decision sits in exactly one);
 * `open` and `done` are the older two-way split, kept for the readers that count them.
 */
export type DecisionQueue = "open" | "done" | "blocked" | "waiting" | "approved" | "not_now" | "by_peakhour";

/** A change Peakhour Summit has not been able to review yet: it waits, is retried hourly for 48 hours, and has one action. */
export interface WaitingReviewView {
  /** `runId:proposalId` */
  id: string;
  runId: string;
  proposalId: string;
  kind: "budget_raise" | "change";
  channel: string;
  /** "A budget raise for Meta Ads is waiting for Peakhour Summit". */
  title: string;
  body: string;
  waitingSince: string;
  /** When it is set aside if still unreviewed. */
  giveUpAt: string;
  attempts: number;
}

export interface DecisionsResponse {
  queue: DecisionQueue;
  /** Newest first. Empty for `blocked`. */
  decisions: DecisionView[];
  /** Only for `blocked`. */
  blocks: GuardrailBlockView[];
  /** Changes waiting for Peakhour Summit; on the first page of `open` only. */
  waiting: WaitingReviewView[];
  /** `open`, `done` and `blocked` always; the four tab counts only when a tab queue was read. */
  counts: Record<"open" | "done" | "blocked", number> & Partial<Record<"waiting" | "approved" | "not_now" | "by_peakhour", number>>;
  /** Pass it back as `cursor` for the next page; absent on the last. */
  nextCursor?: string;
}

export type RecheckReviewResponse = { outcome: "reviewed"; decisionId: string } | { outcome: "closed"; reason: string };

export interface DecisionAskResponse {
  answer: string;
}

export type DecisionAction = "approve" | "hold" | "reject" | "undo";

/** What C5's answer routes send back on success (approve, hold, reject: `status`, `scheduled`; undo: `status`, `reverted`). */
export interface DecideResponse {
  status: DecisionStatus;
  /** The later steps of a move over 20%: not applied yet. */
  scheduled?: unknown[];
}

// -- Channels (H3) -----------------------------------------------------------------------

export type ChannelHealthState = "healthy" | "watch" | "problem" | "not_connected";

export interface ChannelsResponse {
  /** `"none"`: no Growth plan. The channels and campaigns still come back, with spend in each campaign's own currency; every result is absent (`no_growth_plan`). */
  mandate?: "none";
  /** The window the figures cover, on the business clock (as Home's); `to` is exclusive. */
  window: { key: HomeWindowKey; from: string; to: string; days: number };
  outcome: { kind: OutcomeKind; label: string; optimizeFor: "count" | "value" };
  /** What a channel's `outcomes` are: attributed to the channel, not the extra outcomes the ads caused. */
  basis: string;
  /** The same window's whole-business figures, read as Home reads them. */
  totals: {
    spend: Money;
    outcomes: Figure;
    efficiency: Figure;
    /** Home's "Sales from ads". */
    sales?: Money;
    /** The orders credited to the channels that spent, whatever the plan counts; `roas` and `costPerOrder` are over them. */
    orders?: Figure;
    roas?: Figure;
    costPerOrder?: Figure;
  };
  efficiency: { metric: "cost_per_outcome" | "roas"; target: Figure };
  /** One row per ad platform the business can use. `reason` names the fact the state comes from. */
  health: Array<{
    platform: AdPlatform;
    state: ChannelHealthState;
    reason?: string;
    /** The state is only a missing exchange rate for this channel currency (not a warning): the label shows, no badge. */
    stateByCurrency?: true;
    /** The campaigns currencies could not be read just now. */
    billedInUnreadable?: true;
    /** The currency the channel bills in, only when it differs from the plan's: a label, its spend is shown converted. */
    billedIn?: string;
    /** The api's tooltip for the label, including that no budget moves between currencies. */
    billedNote?: string;
    /** Some campaigns record no currency and are counted at face value. */
    currencyNotRecorded?: true;
    spend: Money;
    outcomes: Figure;
    efficiency: Figure;
    /** The value of the orders credited to this channel, read from the orders. */
    sales?: Money;
    /** The orders behind `sales`, and `sales` over `spend`. */
    orders?: Figure;
    roas?: Figure;
  }>;
  /** Spend against outcomes per channel, for the bubble chart. */
  bubbles: Array<{ platform: AdPlatform; spend: Money; outcomes: Figure; efficiency: Figure }>;
  /** Eight buckets of 7 days ending where the window ends (Home's spark buckets), oldest first; `weekStart` is the local day a bucket opens, not a Monday. */
  shareByWeek: Array<{ weekStart: string; /** Currencies with no exchange rate, whose spend is in no share. */ leftOut?: string[]; shares: Array<{ platform: AdPlatform; share: Figure }> }>;
  /** Where the allocator's latest decision would leave each platform's share of daily budget; absent when it has made none. */
  allocatorTarget?: { decisionId: string; status: string; at: string; shares: Array<{ platform: AdPlatform; share: Figure }> };
  pacing: {
    spentThisMonth: Money;
    monthlyCeiling: Money;
    daysLeft: number;
    series?: { daysInMonth: number; points: Array<{ day: number; spend: number }>; ideal: Array<{ day: number; spend: number }>; missingDays: number[] };
  };
  /** Which campaigns are listed, and what is said of their results. */
  campaignsBasis: string;
  campaigns: Array<{
    id: string;
    /** The platform's own campaign id: the Meta and X campaign pages read the platform's list, so they open by it. Absent when the row recorded none. */
    platformCampaignId?: string;
    /** The plan that made it (`ad_campaigns.planId`, written by Start); absent for a campaign made by hand. */
    planId?: string;
    platform: AdPlatform;
    name: string;
    status: string;
    /** The currency the campaign bills in, only when it differs from the plan's; its spend is shown converted. */
    billedIn?: string;
    billedNote?: string;
    currencyNotRecorded?: true;
    dailyBudget: Money;
    /** false for a campaign listed for its spend only (finished, or not run by Peakhour): no budget to show or change. */
    managed?: boolean;
    /** The engine's latest accepted change of the daily budget in the last 30 days, in the campaign's own `currency`. */
    engineChange?: { at: string; from: number; to: number; currency: string };
    spend: Money;
    outcomes: Figure;
    efficiency: Figure;
    /** The channel's credited sales, only when this campaign was the channel's one spender; absent (`channel_runs_several_campaigns`) otherwise. */
    sales?: Money;
    /** What the campaign is for, in the merchant's words. */
    goal?: { key: CampaignGoalKey; label: string };
    /** The local day a finished campaign was planned to end. */
    endsOn?: string;
    /** Orders, return and cost per order carry the same one-spender limit as `sales`; a lead campaign has none (`goal_is_leads`). */
    orders?: Figure;
    roas?: Figure;
    costPerOrder?: Figure;
    /** Lead campaigns only: the leads the platform reports, and the cost of one. */
    leads?: Figure;
    costPerLead?: Figure;
  }>;
}

export type CampaignGoalKey = "orders" | "leads" | "visits" | "awareness" | "engagement" | "installs";

// -- Learning (H4) -----------------------------------------------------------------------

export interface LearningResponse {
  experiments: Array<{
    id: string;
    title: string;
    /** A holdout: `rolling_out`, `running`, `ended` or `abandoned`. A council bet: `running` (acted on) or `ended` (judged). */
    status: string;
    /** Only where the lift reader (a holdout) or the tripwire judge (a council bet) issued a judgement. */
    verdict?: "winner" | "loser" | "inconclusive";
    startedAt?: string;
    /** A holdout's lift: the share of outcomes the ads caused (newest reading). A council bet has none; it is judged by its tripwire. */
    lift: Figure;
    kind: "holdout" | "council_bet";
    /** The range around `lift`; both present only when the reading has power. */
    liftLow?: Figure;
    liftHigh?: Figure;
    /** Why it stopped, for an abandoned holdout. */
    note?: string;
    /** A test of two versions, once it was called: `a` is the version that won, `b` the one it beat. Absent on a holdout and on a bet that is not a test. */
    test?: {
      /** Set only when both versions ran on the same channel; a test across channels gives each version its own `channel`. */
      channel?: AdPlatform;
      days: number;
      measure: "results" | "clicks";
      a: { label: string; channel: AdPlatform; results: number; clicks: number };
      b: { label: string; channel: AdPlatform; results: number; clicks: number };
    };
  }>;
  /**
   * `source: "yours"` rows are this business's own angle and format groups: `liftPer1k` is OUTCOMES per 1,000 views (not lift) and `n` its
   * outcomes. `source: "playbook"` rows are the playbook's priors: `liftPer1k` is the playbook's lift, `n` its samples. Empty, with
   * `basis.creativePatterns` saying why, when there is neither.
   */
  creativePatterns: Array<{ key: string; label: string; hookFormat: string; source: "yours" | "playbook"; liftPer1k: Figure; costPerOutcome: Figure; n: Figure }>;
  benchmarks: Array<{
    metric: string;
    you: Figure;
    p25: Figure;
    p50: Figure;
    p75: Figure;
    n: Figure;
    source: "seed" | "pin";
    /** When the playbook's benchmark was struck, `YYYY-MM-DD`. */
    asOf: string;
  }>;
  /** Weekday (rows, Monday first) by part of day (columns) of credited orders, on the business clock. A cell below the data floor is absent. */
  heatmap: { rows: string[]; columns: string[]; cells: Array<{ row: string; column: string; figure: Figure }> };
  /** What each section is made of, in words (H4). */
  basis: { experiments: string; creativePatterns: string; benchmarks: string; heatmap: string };
  /**
   * GG-3d: customers per stage and shoppers close to buying, as COUNTS from the api's daily step, as of `asOf` (the business-local day,
   * `YYYY-MM-DD`). Absent with no fresh counts; each part absent when it was not counted. `basis` says what each is made of.
   */
  shoppers?: {
    asOf: string;
    customers?: { new: number; repeat: number; loyal: number; lapsing: number; lapsed: number };
    closeToBuying?: { count: number; windowDays: number };
    basis: string;
  };
  /** What the plan's target still rests on; absent when the merchant set it or no layer's number is it any more. */
  targetStartingFrom?: StartingFrom;
}

// -- Rules (H5) --------------------------------------------------------------------------

export interface RulesResponse {
  /** Absent = the engine is off for this business. */
  mandate?: MandateView;
  autonomy: { level: AutonomyLevel; /** The highest level Peakhour earned. The owner may hold the dial lower, never above this. Absent on an older api = the level. */ earnedLevel?: AutonomyLevel; offeredPromotion?: { to: AutonomyLevel; decisionId: string } };
  guardrails: {
    deniedChannels: string[];
    allowedChannels: string[] | null;
    approvedAssetsOnly: boolean;
    blockedTerms: string[];
    quietHours: { start: string; end: string } | null;
    blackoutDates: Array<{ from: string; to: string; label?: string }>;
    /** The one business clock (plan 2.1). */
    timeZone: string | null;
    adsHalted: boolean;
  };
  connections: Array<{
    platform: AdPlatform;
    connected: boolean;
    currency?: string;
    /** True when the account bills in another currency than the mandate (a label: spend is converted; no budget moves across currencies). */
    currencyMismatch: boolean;
    /** The currencies other than the plan's that the account or its campaigns bill in. */
    billedIn?: string;
    currencyNotRecorded?: true;
    billedInUnreadable?: true;
    /** C3's readiness of the conversion signal; absent for a platform the signal step does not cover. */
    signal?: SignalStateView;
  }>;
  /** The lines the engine never crosses, at any level (H5). */
  neverCrossed: string[];
  /** A mandate change waiting for its signed link and code; absent when none is. */
  pendingChange?: { decisionId: string; summary: string; expiresAt: string };
  /** PL-3: the live and paused campaigns and the goal each serves; absent with no plan. */
  campaigns?: GoalCampaignView[];
}

export type SignalStateView = "ready" | "untracked_accepted" | "needed" | "needs_primary_goal" | "not_connected";

/** `PATCH /v1/growth/v2/rules` (H5): the rules as they now stand, and the mandate change it started, if any. */
export interface RulesPatchResponse extends RulesResponse {
  mandateChange?: { decisionId: string; linkSent: true; via: "signed_link_otp" };
  /** GM-3: an owner or admin's change applied at once (no link, no code); `RulesResponse` already shows it. */
  mandateApplied?: { via: "in_app" };
}

/** The guardrail edit of `PATCH /rules`: a key left out keeps what is stored; null, [] or false clears. */
export interface GuardrailsPatch {
  deniedChannels?: AdPlatform[];
  allowedChannels?: AdPlatform[] | null;
  approvedAssetsOnly?: boolean;
  blockedTerms?: string[];
  quietHours?: { start: string; end: string } | null;
  blackoutDates?: Array<{ from: string; to: string; label?: string }>;
  timeZone?: string;
}

/** A goal to add (PL-2): its target may be left to the playbook's default for its outcome. */
export interface GoalAdd {
  lineId?: string;
  outcome: { kind: OutcomeKind; source: OutcomeSource; focus?: NonNullable<MandateOutcome["focus"]>; optimizeFor?: "count" | "value" };
  perMonth?: number;
  share: number;
  target?: MandateTarget;
  targetSource?: "playbook" | "merchant";
  /** PL-9: a goal that starts later is `scheduled`; the dates are ISO instants. */
  status?: "active" | "scheduled";
  startsAt?: string;
  endsAt?: string;
}

/** The api's bounds on a goal sentence (`zGoalParseRequest`: 3 to 300 characters once trimmed). */
export const GOAL_TEXT_MIN = 3;
export const GOAL_TEXT_MAX = 300;

/** What `POST /v1/growth/v2/goals/parse` answers when a goal comes back (PL-9): a DRAFT in the shape of `GoalAdd` (`share` only if the sentence gave one), and a sentence saying it. Nothing is applied. */
export interface GoalParseResponse {
  goal: Omit<GoalAdd, "share" | "outcome"> & { share?: number; outcome: { kind: OutcomeKind; source: OutcomeSource; optimizeFor: "count" | "value" }; status: "active" | "scheduled" };
  restatement: string;
  charged: boolean;
}

/** The mandate edit of `PATCH /rules`: it never writes the mandate, it sends a confirmation link. */
export interface MandatePatch {
  /** The goal an `outcome` or `target` change is for. The Goals page always names it. */
  goalId?: string;
  outcome?: { kind: OutcomeKind; source: OutcomeSource; focus?: NonNullable<MandateOutcome["focus"]>; optimizeFor?: "count" | "value" };
  monthlyCeiling?: number;
  target?: MandateTarget;
  /** A new goal, listed last. */
  add?: GoalAdd;
  /** Goals that end: each stays in the plan as done. */
  end?: string[];
  /** Every goal, in the order to list them. */
  order?: string[];
  /** Each named goal's share of the ceiling; the active goals' shares must add up to 1. */
  shares?: Record<string, number>;
  /** PL-3: campaigns given to a goal, or to none (no `goalId`). */
  assign?: Array<{ campaignId: string; goalId?: string }>;
}

export type RulesPatchBody = { guardrails: GuardrailsPatch } | { mandate: MandatePatch };

// -- Onboarding (H5, C6b) -----------------------------------------------------------------

/** `POST /v1/growth/v2/onboarding/draft`. Every field is optional: an empty body asks for the first look. */
export interface FirstRunDraftRequest {
  /** The merchant's answer to "Which best describes you?"; must be one of the tie's candidates. */
  playbookId?: string;
  /** The merchant's yes to "Do customers visit you in person?". */
  customersVisitInPerson?: boolean;
  /** GH-E: the merchant's answer to "What kind of business is this?" (prefilled from `startingPlan.businessType`). */
  businessType?: BusinessType;
  /** GH-E: the merchant's answer to "What do you want more of?". */
  wantMore?: WantMore;
}

/** GH-E: the kinds of business a starting plan is keyed by (mirror of the api's `BUSINESS_TYPES`). */
export type BusinessType = "store" | "service_b2b" | "local" | "app" | "other";
/** GH-E: the four answers to "What do you want more of?". */
export type WantMore = "orders" | "leads" | "awareness" | "visits";

/** GH-E (api `StartingPlan`): the plan a business starts from, by kind. Nothing in it is applied until the owner starts the plan. */
export interface StartingPlan {
  businessType: { value: BusinessType; basis: string[]; default: boolean };
  /** True when the kind was detected, not confirmed: ask, with `businessType.value` preselected. */
  askBusinessType: boolean;
  businessTypes: BusinessType[];
  wantMore: { options: Array<{ key: WantMore; label: string }>; selected: WantMore; default: boolean };
  goals: Array<{
    kind: string;
    label: string;
    why: string;
    target?: { value: number; unit: "cost_per_outcome" | "roas"; currency?: string; low: number; high: number; basis: string[]; default: boolean };
  }>;
  /** Kinds this want could be measured on that are not offered yet; shown as "not available", never dropped. */
  notOffered: Array<{ kind: string; reason: string }>;
  channels: Array<{ platform: AdPlatform; role: "lead" | "test"; monthlyShare: number; what: string; connected: boolean; basis: string[]; default: boolean }>;
  /** The monthly budget to CONFIRM (never applied by itself); `{ absent }` says why there is none. */
  budget: { value: { amount: number; currency: string }; basis: string[]; default: boolean; needsConfirmation: true } | { absent: string };
  /** True when there is no history to start from: every number is a starting default. */
  newBusiness: boolean;
}

/**
 * PL-7: which layer a starting number came from (api `StartingFrom`). `own` carries `n`, the outcomes behind it; `pooled` and `everyone`
 * a `band` ("20-49", "50-99", "100+") and the `industry` slug; `line` and `playbook` a `label` (none for the default playbook).
 * The words live in `startingFromWords`, nowhere else.
 */
export interface StartingFrom {
  layer: "own" | "pooled" | "line" | "playbook" | "everyone";
  n?: number;
  band?: string;
  industry?: string;
  label?: string;
  /** PL-5: the whole sentence for a plan that starts from a guess (its business type has no plan yet); shown as it is. */
  reason?: string;
}

export interface DraftOffer {
  kind: OutcomeKind;
  source: OutcomeSource;
  optimizeFor: "count" | "value";
  /** The kind's own word: "Sales", "Bookings". */
  label: string;
  focusSuggestions: Array<{ by: "product_type" | "tag" | "vendor"; values: string[]; label: string; source: "playbook" | "revenue"; revenue: number }>;
  focusWindowDays?: number;
  defaultTarget?: { kind: "cost_per_outcome"; value: number; low: number; high: number; currency: string } | { kind: "roas"; value: number; low: number; high: number };
  targetSource: "playbook" | "merchant";
  /** Where `defaultTarget` came from. Absent with no default. */
  startingFrom?: StartingFrom;
}

/** What would unlock a goal, as the api words it (FR). `url` is set only for Google's own help page. */
export type NeedTarget = "connected_accounts" | "your_business" | "ga4_key_events_help";
export interface DraftNeed {
  need: string;
  /** One plain sentence in the merchant's words. */
  sentence: string;
  target: NeedTarget;
  url?: string;
}
/** A goal the business could plausibly have but cannot be measured on yet: shown dimmed, never selectable. */
export interface DraftLockedGoal {
  kind: OutcomeKind;
  label: string;
  /** Never empty; the first is the one a card shows. */
  needs: DraftNeed[];
}

export interface DraftChannel {
  platform: AdPlatform;
  role: "lead" | "test";
  /** A fraction of the ceiling; the shares of a plan add up to 1. */
  monthlyShare: number;
  reason: string;
  connected: boolean;
  /** Where `monthlyShare` came from. */
  startingFrom: StartingFrom;
  /** Where the channel's response curve came from; shown nowhere (the allocator's detail), kept for the mirror. */
  curveStartingFrom?: StartingFrom;
}

export interface FirstRunDraftResponse {
  /** GH-E: the starting plan by kind of business. Absent when the business already has a plan. */
  startingPlan?: StartingPlan;
  /** GH-LIMITS: a monthly ceiling PROPOSED from the business's own sales, margin or lead value; the owner confirms it. */
  ceilingProposal?: { value: { amount: number; currency: string }; basis: string[]; default: boolean } | { absent: string };
  /** PL-5: present while the plan starts from a broader or new playbook: every number is a starting guess their results replace. Show `reason` as it is. */
  startingFrom?: StartingFrom;
  /** PL-5b: present only while a playbook for this business's new type is being built. Ask again every few seconds (`newTypeRefetchInterval`). */
  newType?: { state: "drafting" };
  /** True when the business already has a mandate: the plan is changed from Rules, not drafted again. */
  alreadyActive: boolean;
  currency?: string;
  /** The business clock. Absent until it is set; the mandate cannot be confirmed without it. */
  timeZone: { value: string } | { absent: string; suggested?: string };
  offers: DraftOffer[];
  /** FR: the plausible goals that are not offered, with what unlocks each. */
  locked: DraftLockedGoal[];
  askAboutStores: boolean;
  /** `line` is the business's own line (PL-1). */
  playbook?: { id: string; version: number; title: string; line?: { id: string; label: string } };
  /** More than one playbook fits equally: ask "Which best describes you?" and send the answer back as `playbookId`. */
  tie?: { candidates: Array<{ playbookId: string; version: number; title: string }> };
  channels: DraftChannel[];
  ceilingBands: { currency: string; bands: Array<{ key: "starter" | "steady" | "growth"; amount: number }> } | { absent: string };
  excludedByGuardrails: AdPlatform[];
  /** PL-3: "What do you sell?": every line of the playbook, scored. Absent when it has none: one goal, as before. */
  lines?: DraftLine[];
  /** PL-3: the campaigns, each with the line its words suggest, for the last step. */
  campaigns?: DraftCampaign[];
}

/** One line of the playbook on First run (PL-3). */
export interface DraftLine {
  id: string;
  label: string;
  /** Any evidence the business sells it: pre-ticked. */
  matched: boolean;
  score: number;
  why: string;
  /** The outcomes it may be measured on, with its own default targets. */
  offers: DraftOffer[];
  /** FR: the plausible goals this line cannot be measured on yet. */
  locked: DraftLockedGoal[];
  /** Its minimum monthly budget in the plan's currency, for the suggested split. */
  minMonthlyBudget?: number;
}

export interface DraftCampaign {
  campaignId: string;
  platform: AdPlatform;
  name: string;
  status: "active" | "paused";
  /** The line its name or targeting points to; absent on a tie or no hit. */
  suggestedLineId?: string;
  why: string;
}

/** One goal of the plan First run sends (PL-2). The server names it. */
export interface ConfirmGoal {
  lineId?: string;
  outcome: MandateOutcome;
  perMonth?: number;
  share: number;
  target: MandateTarget;
  targetSource: "playbook" | "merchant";
  /** PL-3: the campaigns given to this goal at First run's last step. */
  campaignIds?: string[];
}

/** The plan `POST /onboarding/confirm` validates (W1) and stores pending until its link and code are accepted. */
export interface ConfirmPlanBody {
  goals: ConfirmGoal[];
  currency: string;
  monthlyCeiling: number;
  /** GH-E: the kind of business shown to and confirmed by the owner in First run. */
  businessType?: BusinessType;
  playbook?: { id: string; version: number };
  approvers?: string[];
}

export interface OnboardingConfirmResponse {
  /** The signed link has been sent; the mandate is written only after its OTP. */
  linkSent: boolean;
  via: "signed_link_otp";
}

/** `POST /onboarding/start` (GM-3): the signed-in owner or admin pressed Start plan, so the plan is on. */
export interface OnboardingStartResponse {
  activated: true;
  via: "in_app";
  holdout: { started: true; method: "geo" | "switchback" } | { started: false; reason: string };
  /** Whether the WhatsApp copy of the plan went (best effort: false with no verified number). */
  noticeSent: boolean;
}

// -- The client ----------------------------------------------------------------------------

const BASE = "/v1/growth/v2";

/** `&from=&to=` for a custom window, and nothing for a preset (the api ignores them there). */
export function rangeQuery(window: HomeWindowKey, range?: WindowRange): string {
  return window === "custom" && range ? `&from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}` : "";
}

export const growthV2Api = {
  homeRules: () => api.get<HomeRulesResponse>(`${BASE}/home/rules`),
  home: (window: HomeWindowKey = "7d", compare: HomeCompare = "last_period", range?: WindowRange, series?: "prior") =>
    api.get<HomeResponse>(`${BASE}/home?window=${window}&compare=${compare}${rangeQuery(window, range)}${series ? `&series=${series}` : ""}`),
  decisions: (queue: DecisionQueue, opts: { cursor?: string; limit?: number } = {}) => {
    const q = new URLSearchParams({ status: queue });
    if (opts.cursor) q.set("cursor", opts.cursor);
    if (opts.limit) q.set("limit", String(opts.limit));
    return api.get<DecisionsResponse>(`${BASE}/decisions?${q.toString()}`);
  },
  /** One decision by id, in any state: a linked `?item=` that is not on the page being read. */
  decision: (id: string) => api.get<{ decision: DecisionView }>(`${BASE}/decisions/${encodeURIComponent(id)}`),
  decide: (id: string, action: DecisionAction, adAccountId?: string) => {
    const url = `${BASE}/decisions/${encodeURIComponent(id)}/${action}`;
    return adAccountId ? api.post<DecideResponse>(url, { adAccountId }) : api.post<DecideResponse>(url);
  },
  /** "Check it again now": one more review of a waiting change. */
  recheckReview: (runId: string, proposalId: string) =>
    api.post<RecheckReviewResponse>(`${BASE}/decisions/waiting/${encodeURIComponent(runId)}/${encodeURIComponent(proposalId)}/recheck`),
  /** Ask Peakhour Summit. A priced task: the signed quote the merchant was shown travels as `x-peaks-quote`, and one key per click makes a retry one charge. */
  askSummit: (question: string, quoteToken?: string) =>
    api.post<SummitAskResponse>(BASE + "/council", { question }, { ...newActionKey(), ...(quoteToken ? { "x-peaks-quote": quoteToken } : {}) }),
  /** Turn a sentence into a draft goal. A priced task, like `askSummit`: the quote travels as `x-peaks-quote`, one key per click. */
  parseGoal: (text: string, quoteToken?: string) =>
    api.post<GoalParseResponse>(BASE + "/goals/parse", { text }, { ...newActionKey(), ...(quoteToken ? { "x-peaks-quote": quoteToken } : {}) }),
  ask: (id: string, question: string) =>
    api.post<DecisionAskResponse>(`${BASE}/decisions/${encodeURIComponent(id)}/ask`, { question }),
  channels: (window: HomeWindowKey = "7d", range?: WindowRange) => api.get<ChannelsResponse>(`${BASE}/channels?window=${window}${rangeQuery(window, range)}`),
  learning: () => api.get<LearningResponse>(`${BASE}/learning`),
  rules: () => api.get<RulesResponse>(`${BASE}/rules`),
  patchRules: (body: RulesPatchBody) => api.patch<RulesPatchResponse>(`${BASE}/rules`, body),
  draft: (body: FirstRunDraftRequest) => api.post<FirstRunDraftResponse>(`${BASE}/onboarding/draft`, body),
  confirm: (body: ConfirmPlanBody) => api.post<OnboardingConfirmResponse>(`${BASE}/onboarding/confirm`, body),
  start: (body: ConfirmPlanBody) => api.post<OnboardingStartResponse>(`${BASE}/onboarding/start`, body),
};

/**
 * The sample data loads on demand: it is ~15 KB that only a 501 ever needs, and these
 * hooks run in the dashboard shell (the nav asks for Rules on every page), so a static
 * import would ship the fixtures with every dashboard page.
 */
const fixtures = () => import("@/lib/growth-v2-fixtures");

// -- 501 NOT_BUILT and the preview fallback --------------------------------------------------

/** True for the one error that means "no lane has built this route yet". */
export function isNotBuilt(err: unknown): err is ApiError {
  return err instanceof ApiError && err.status === 501 && err.code === NOT_BUILT;
}

/** The plan row an unbuilt route names in its details, e.g. "H1". */
export function notBuiltRow(err: ApiError): string | undefined {
  const d = err.details as Partial<NotBuiltDetails> | undefined;
  return typeof d?.row === "string" ? d.row : undefined;
}

/**
 * What a screen reads: the data, and whether it is the prototype's sample.
 * `row` names the plan row that will replace the sample, when the api said so.
 */
export interface V2Result<T> {
  data: T;
  preview: boolean;
  row?: string;
}

/**
 * Run `fetcher`; when the route answers 501 NOT_BUILT, hand back `fixture`
 * flagged as a preview. Every other failure is rethrown untouched.
 */
export async function loadOrPreview<T>(fetcher: () => Promise<T>, fixture: () => T | Promise<T>): Promise<V2Result<T>> {
  try {
    return { data: await fetcher(), preview: false };
  } catch (err) {
    if (isNotBuilt(err)) return { data: await fixture(), preview: true, row: notBuiltRow(err) };
    throw err;
  }
}

// -- Hooks, one per screen ---------------------------------------------------------------------

const key = (businessId: string | undefined, screen: string, ...rest: unknown[]) =>
  ["growth-v2", businessId ?? "none", screen, ...rest] as const;

/** What the Growth home draws: the response, and the chart series read out of it. */
export interface HomeScreenData extends V2Result<HomeResponse> {
  series?: HomeSeries;
  pacingSeries?: PacingSeries;
}

/** The two answers the api gives instead of a page: the engine is off, or there is no business clock. */
export type HomeRefusalCode = "NO_MANDATE" | "NO_BUSINESS_CLOCK";
export interface HomeRefusal {
  refusal: HomeRefusalCode;
  preview: false;
}

/**
 * Fetch Growth home, or its refusal as DATA. ★A refusal is an answer, not an error: as data it stays on screen through
 * refetches (an error clears the moment one starts) and is never retried.
 */
/** The refusal an error is, if it is one: the api answers these two instead of a page. */
export function refusalOf(err: unknown): HomeRefusal | undefined {
  return err instanceof ApiError && (err.code === "NO_MANDATE" || err.code === "NO_BUSINESS_CLOCK") ? { refusal: err.code, preview: false } : undefined;
}

export async function loadHome(fetcher: () => Promise<HomeResponse>): Promise<HomeScreenData | HomeRefusal> {
  try {
    const r = await loadOrPreview(fetcher, async () => (await fixtures()).FIXTURE_HOME);
    return { ...r, ...seriesFromHome(r.data) };
  } catch (err) {
    const refusal = refusalOf(err);
    if (refusal) return refusal;
    throw err;
  }
}

/** `placeholderData` that carries the last window over only while the business is the same one. */
export function sameBusiness(businessId: string | undefined) {
  return <T,>(previous: T | undefined, previousQuery: { queryKey: readonly unknown[] } | undefined): T | undefined =>
    previousQuery?.queryKey[1] === (businessId ?? "none") ? previous : undefined;
}

export function growthV2HomeQuery(businessId: string | undefined, window: HomeWindowKey = "7d", compare: HomeCompare = "last_period", range?: WindowRange, series?: "prior") {
  return queryOptions({
    queryKey: [...(window === "custom" && range ? key(businessId, "home", window, compare, range.from, range.to) : key(businessId, "home", window, compare)), ...(series ? [series] : [])],
    queryFn: (): Promise<HomeScreenData | HomeRefusal> => loadHome(() => growthV2Api.home(window, compare, range, series)),
    enabled: !!businessId,
    staleTime: 30_000,
    // Changing the window keeps the last one on screen until the next arrives, instead of collapsing to a skeleton.
    // ★Only for the same business: another business's figures must never stand in for this one's.
    placeholderData: sameBusiness(businessId),
  });
}

/** The rules behind the automatic actions. Read only; a failed read leaves the card out and says so, it never blocks the page. */
export function useGrowthV2HomeRules() {
  const { business } = useAuth();
  const businessId = business?._id;
  return useQuery({
    queryKey: key(businessId, "home-rules"),
    queryFn: () => growthV2Api.homeRules(),
    enabled: !!businessId,
    staleTime: 5 * 60_000,
    retry: false,
  });
}

export function useGrowthV2Home(window: HomeWindowKey = "7d", compare: HomeCompare = "last_period", range?: WindowRange) {
  const { business } = useAuth();
  return useQuery(growthV2HomeQuery(business?._id, window, compare, range));
}

/**
 * Home, with the weekly outcomes one window earlier as well (`series=prior`) when `withPrior` is on, for What's working's dashed prior line: still ONE read,
 * not a second one. With it off this is Home's own read (the same key). A compare-on read has its own key, so Home and the prefetch keep theirs.
 */
export function useGrowthV2HomeWithPrior(window: HomeWindowKey = "7d", compare: HomeCompare = "last_period", range?: WindowRange, withPrior = false) {
  const { business } = useAuth();
  return useQuery(growthV2HomeQuery(business?._id, window, compare, range, withPrior ? "prior" : undefined));
}

/** The decisions a screen reads: every page so far, merged, and whether there is another. */
export interface DecisionsScreenData extends V2Result<DecisionsResponse> {
  hasMore: boolean;
}

/**
 * One queue of the Decisions screen, a page at a time (`fetchNextPage`).
 *
 * A PREVIEW ONLY ON 501: the sample comes back for `NOT_BUILT` and for nothing else; a 500 or a 403 reaches the
 * merchant as an error. A preview is one page, so it never has another.
 */
/** Every page so far as one result. A stable function, so the query does not re-select on each render. */
export function mergeDecisionPages(d: { pages: Array<V2Result<DecisionsResponse>> }): DecisionsScreenData {
  const first = d.pages[0]!;
  const last = d.pages[d.pages.length - 1]!;
  return {
    // The counts of the newest page: the freshest the screen has.
    // `waiting` rides the first page only; later pages carry none.
    data: { ...last.data, decisions: d.pages.flatMap((p) => p.data.decisions), blocks: d.pages.flatMap((p) => p.data.blocks), waiting: first.data.waiting ?? [] },
    preview: first.preview,
    ...(first.row !== undefined ? { row: first.row } : {}),
    hasMore: last.data.nextCursor !== undefined,
  };
}

export function useGrowthV2Decisions(queue: DecisionQueue = "open") {
  const { business } = useAuth();
  return useInfiniteQuery({
    queryKey: key(business?._id, "decisions", queue),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      loadOrPreview(
        () => growthV2Api.decisions(queue, pageParam ? { cursor: pageParam } : {}),
        async () => (await fixtures()).previewDecisions(queue),
      ),
    getNextPageParam: (last) => last.data.nextCursor,
    select: mergeDecisionPages,
    enabled: !!business?._id,
    staleTime: 15_000,
  });
}

/** The decision a link names (`?item=`), by its own id; only for a well-formed id. */
export function useGrowthV2Decision(id: string | null) {
  const { business } = useAuth();
  const valid = id !== null && /^[a-f0-9]{24}$/i.test(id);
  return useQuery({
    queryKey: key(business?._id, "decision", id),
    queryFn: async () => (await growthV2Api.decision(id!)).decision,
    enabled: !!business?._id && valid,
    staleTime: 15_000,
    retry: false,
  });
}

/**
 * ONE number for the readers that need one (the Do next line, What changed): the `open` queue's count, the same set the Do next rows are made from. The Decisions screen's four tab
 * counts do NOT come from here: they are read with the tab's own page (`counts` of that read), so they are never a second request that can disagree with it.
 */
export function useGrowthV2DecisionCounts() {
  const { business } = useAuth();
  return useQuery<V2Result<DecisionsResponse["counts"]>>({
    queryKey: key(business?._id, "decision-counts"),
    queryFn: async () => {
      const r = await loadOrPreview(() => growthV2Api.decisions("open", { limit: 1 }), async () => (await fixtures()).previewDecisions("open"));
      return { data: r.data.counts, preview: r.preview, ...(r.row !== undefined ? { row: r.row } : {}) };
    },
    enabled: !!business?._id,
    staleTime: 15_000,
  });
}

export interface ChannelsScreenData extends V2Result<ChannelsResponse> {
  pacingSeries?: PacingSeries;
}

/** The two answers the api gives instead of the page (as Home's): the engine is off, or there is no business clock. */
export interface ChannelsRefusal {
  refusal: HomeRefusalCode;
  preview: false;
}

/** The pacing chart's series, from the response (the preview sample carries its own). */
export function pacingSeriesFrom(c: ChannelsResponse): PacingSeries | undefined {
  const s = c.pacing.series;
  return s ? { points: s.points, daysInMonth: s.daysInMonth, missingDays: s.missingDays } : undefined;
}

/**
 * Fetch Channels & money, or its refusal as DATA (see `loadHome`). ★NEVER A SAMPLE (re-audit fd7): the screens no longer guard `preview`, so a 501 is thrown like any other
 * failure and shows the normal error, instead of the prototype's figures standing in for real ones.
 */
export async function loadChannels(fetcher: () => Promise<ChannelsResponse>): Promise<ChannelsScreenData | ChannelsRefusal> {
  try {
    const r: V2Result<ChannelsResponse> = { data: await fetcher(), preview: false };
    const series = pacingSeriesFrom(r.data);
    return series ? { ...r, pacingSeries: series } : r;
  } catch (err) {
    if (err instanceof ApiError && (err.code === "NO_MANDATE" || err.code === "NO_BUSINESS_CLOCK")) return { refusal: err.code, preview: false };
    throw err;
  }
}

export function useGrowthV2Channels(window: HomeWindowKey = "7d", range?: WindowRange) {
  const { business } = useAuth();
  return useQuery<ChannelsScreenData | ChannelsRefusal>({
    queryKey: window === "custom" && range ? key(business?._id, "channels", window, range.from, range.to) : key(business?._id, "channels", window),
    queryFn: () => loadChannels(() => growthV2Api.channels(window, range)),
    enabled: !!business?._id,
    staleTime: 30_000,
    placeholderData: sameBusiness(business?._id),
  });
}

/** Learning, or the refusal the api gives instead of one (the same two as Growth home). */
export async function loadLearning(fetcher: () => Promise<LearningResponse>): Promise<V2Result<LearningResponse> | HomeRefusal> {
  try {
    return await loadOrPreview(fetcher, async () => (await fixtures()).FIXTURE_LEARNING);
  } catch (err) {
    const refusal = refusalOf(err);
    if (refusal) return refusal;
    throw err;
  }
}

export function useGrowthV2Learning() {
  const { business } = useAuth();
  return useQuery<V2Result<LearningResponse> | HomeRefusal>({
    queryKey: key(business?._id, "learning"),
    queryFn: () => loadLearning(growthV2Api.learning),
    enabled: !!business?._id,
    staleTime: 60_000,
  });
}

/** The rules fetch itself, so the dashboard shell (lib/growth-v2-rules-shell.ts) can run it without importing this whole module up front. */
export function loadGrowthV2Rules(): Promise<V2Result<RulesResponse>> {
  return loadOrPreview(growthV2Api.rules, async () => (await fixtures()).FIXTURE_RULES);
}

export function useGrowthV2Rules() {
  const { business } = useAuth();
  return useQuery<V2Result<RulesResponse>>({
    queryKey: growthV2RulesKey(business?._id),
    queryFn: loadGrowthV2Rules,
    enabled: !!business?._id,
    staleTime: GROWTH_V2_RULES_STALE_MS,
    // The nav asks on every dashboard page; a 403 for a business without Growth is an answer, not a blip.
    retry: growthV2RulesRetry,
  });
}

/**
 * The mandate a screen may take its currency and outcome unit from: the rules
 * result, but only when it is the same kind of data as the screen. A live
 * decisions list must not be formatted with the sample mandate, and a preview must
 * not borrow a live one.
 */
export function mandateFor(rules: V2Result<RulesResponse> | undefined, screenPreview: boolean): MandateView | undefined {
  return rules && rules.preview === screenPreview ? rules.data.mandate : undefined;
}

/**
 * The First-run plan. `onboarding/draft` is a POST, but it only reads: it writes nothing, so it is a query, asked again
 * whenever an answer changes. The previous answer stays on screen while the next one loads, so the page does not blink.
 */
export function useFirstRunDraft(body: FirstRunDraftRequest, opts: { enabled?: boolean } = {}) {
  const { business } = useAuth();
  // PL-5b: while the api says it is building the playbook for a new type, ask again every 4 s, for at most 60 s from the first time it said so.
  const waitStart = useRef<{ for: string; at: number } | undefined>(undefined);
  const queryKey = key(business?._id, "first-run-draft", body);
  const keyText = JSON.stringify(queryKey);
  return useQuery<FirstRunDraftResponse>({
    queryKey,
    queryFn: () => growthV2Api.draft(body),
    enabled: !!business?._id && opts.enabled !== false,
    placeholderData: keepPreviousData,
    staleTime: 0,
    retry: false,
    refetchInterval: (q) => {
      const drafting = isDraftingNewType(q.state.data);
      if (!drafting) { waitStart.current = undefined; return false; }
      // the 60 s belongs to one business and one set of answers: another key starts its own
      if (waitStart.current?.for !== keyText) waitStart.current = { for: keyText, at: Date.now() };
      return newTypeRefetchInterval(drafting, waitStart.current.at, Date.now());
    },
  });
}

/** Send the plan to WhatsApp for confirmation. Nothing is written to the mandate until the link's code is accepted. */
export function useConfirmPlan() {
  const qc = useQueryClient();
  const { business } = useAuth();
  const businessId = business?._id;
  return useMutation({
    mutationFn: (body: ConfirmPlanBody) => growthV2Api.confirm(body),
    onSuccess: (_res, body) => {
      // GM-2: the api does not report a pending first plan, so Growth home is told here, whichever screen sent it.
      rememberPendingPlan(businessId, body);
      return qc.invalidateQueries({ queryKey: ["growth-v2"] });
    },
  });
}

/**
 * GM-3: press Start plan. The signed-in owner or admin IS the confirmation, so the plan is on when this resolves. A link someone sent
 * earlier is finished business, so the remembered send is forgotten, and every Growth v2 read (the nav among them) is fetched again.
 */
export function useStartPlan() {
  const qc = useQueryClient();
  const { business } = useAuth();
  const businessId = business?._id;
  return useMutation({
    mutationFn: (body: ConfirmPlanBody) => growthV2Api.start(body),
    onSuccess: () => {
      forgetPendingPlan(businessId);
      return qc.invalidateQueries({ queryKey: ["growth-v2"] });
    },
  });
}

/**
 * Edit the rules: a guardrail change is saved at once. A mandate change by an owner or admin is saved at once too (GM-3); anyone else's
 * sends a confirmation link and writes nothing.
 * Either way the answer is the rules as they now stand, so the screen is set from it and not from a guess.
 */
export function usePatchRules() {
  const qc = useQueryClient();
  const { business } = useAuth();
  return useMutation({
    mutationFn: (body: RulesPatchBody) => growthV2Api.patchRules(body),
    onSuccess: (rules) => {
      qc.setQueryData<V2Result<RulesResponse>>(key(business?._id, "rules"), { data: rules, preview: false });
      // The nav and the other screens read the same facts under their own keys.
      return qc.invalidateQueries({ queryKey: ["growth-v2"] });
    },
  });
}

/**
 * Approve, hold, reject or undo a decision (C5's routes). It settles by refetching: a 409 can still have moved the
 * decision (an approve the platform refused goes back to `held`), so the queues are read again whatever the answer was.
 * The Decisions screen never calls this on a preview sample.
 */
export function useDecideV2() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; action: DecisionAction; adAccountId?: string }) => growthV2Api.decide(v.id, v.action, v.adAccountId),
    // Every Growth v2 screen reads the decision queue's effects, so refetch them all.
    onSettled: () => qc.invalidateQueries({ queryKey: ["growth-v2"] }),
  });
}

/**
 * "Check it again now" on a change waiting for Peakhour Summit. A review can end in a decision, so every Growth v2 screen is
 * read again whatever the answer was (a refusal such as "still can't finish" changes nothing, a success moves the change).
 */
export function useRecheckReviewV2() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { runId: string; proposalId: string }) => growthV2Api.recheckReview(v.runId, v.proposalId),
    onSettled: () => qc.invalidateQueries({ queryKey: ["growth-v2"] }),
  });
}

/** Ask a question about one decision. Free, and moves nothing: no refetch. */
export function useAskDecisionV2() {
  return useMutation({ mutationFn: (v: { id: string; question: string }) => growthV2Api.ask(v.id, v.question) });
}

/** Describe a goal in your own words (PL-9). One call of `mutate` is one click. Only the Peaks balance changed: the plan did not. */
export function useParseGoal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { text: string; quoteToken?: string }) => growthV2Api.parseGoal(v.text, v.quoteToken),
    onSuccess: () => void qc.invalidateQueries({ queryKey: [CREDITS_KEY] }),
  });
}

/**
 * Ask Peakhour Summit a question (SUM-5). One call of `mutate` is one click, so it gets one `Idempotency-Key`. A review that met may have queued a
 * suggested action, so every Growth v2 screen is read again; the Peaks balance changed too.
 */
export function useAskSummitV2() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { question: string; quoteToken?: string }) => growthV2Api.askSummit(v.question, v.quoteToken),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["growth-v2"] });
      void qc.invalidateQueries({ queryKey: [CREDITS_KEY] });
    },
  });
}
