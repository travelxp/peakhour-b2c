/**
 * The campaign builder's adapter: one plan, saved on the server (CA-1), changed in words (CA-2), checked against the store's own margin (CA-4) and history (CA-6),
 * and started once on every chosen channel by the api (CA-3), which rolls everything back when one channel refuses.
 *
 * What this module holds: the plan's types and the pure maths the page shows while a person edits (budget split, daily spend, pre-flight, applying the words'
 * fields), and `planApi`, the one place that calls `/v1/growth/plans`. Nothing here invents a number: a limit or a forecast the api cannot source arrives as
 * null with a reason, and the page says "Not available yet".
 */

import { api, ApiError, newActionKey } from "@/lib/api";
import { metaPostKind } from "@/lib/boost-link";
import { settingsChannelForApp, type SettingsChannelKey, type SettingsSpecAnswer, type SettingValue } from "@/lib/channel-settings-spec";

// ── Goals ─────────────────────────────────────────────────────────────────────────────────

export type PlanGoalKey = "orders" | "leads" | "win_back" | "visits" | "awareness" | "boost_post";

export interface PlanGoal {
  key: PlanGoalKey;
  /** The merchant's words. */
  label: string;
  /** What a result is called under this goal. */
  result: string;
  /** The platform objective, never shown as the chip text (the chip is the merchant's word for it). */
  objectives: Record<SettingsChannelKey, string>;
  /** Apps Peakhour recommends for this goal, best first. */
  recommend: PlanAppKey[];
}

export const PLAN_GOALS: readonly PlanGoal[] = [
  { key: "orders", label: "More orders", result: "orders", objectives: { meta: "Sales", google: "Sales", linkedin: "Website visits", x: "Website traffic", tiktok: "Sales" }, recommend: ["instagram", "facebook", "google_search", "google_shopping"] },
  { key: "leads", label: "More leads", result: "leads", objectives: { meta: "Leads", google: "Leads", linkedin: "Lead generation", x: "Website traffic", tiktok: "Lead generation" }, recommend: ["linkedin", "facebook", "instagram", "google_search"] },
  { key: "win_back", label: "Bring back customers", result: "orders", objectives: { meta: "Sales", google: "Sales", linkedin: "Website visits", x: "Website traffic", tiktok: "Sales" }, recommend: ["instagram", "facebook", "google_search"] },
  { key: "visits", label: "More visits to my site", result: "site visits", objectives: { meta: "Traffic", google: "Traffic", linkedin: "Website visits", x: "Website traffic", tiktok: "Traffic" }, recommend: ["google_search", "facebook", "instagram"] },
  { key: "awareness", label: "More people know us", result: "people reached", objectives: { meta: "Awareness", google: "Awareness", linkedin: "Brand awareness", x: "Reach", tiktok: "Reach" }, recommend: ["instagram", "facebook", "youtube"] },
  { key: "boost_post", label: "Boost a post", result: "engagements", objectives: { meta: "Engagement", google: "Awareness", linkedin: "Engagement", x: "Engagements", tiktok: "Video views" }, recommend: ["linkedin", "facebook", "instagram"] },
];

export function goalByKey(key: string | null | undefined): PlanGoal {
  return PLAN_GOALS.find((g) => g.key === key) ?? PLAN_GOALS[0]!;
}

// ── Apps (where it runs) ─────────────────────────────────────────────────────────────────

export type PlanAppKey = "instagram" | "facebook" | "messenger" | "threads" | "whatsapp_status" | "google_search" | "google_shopping" | "youtube" | "linkedin" | "x" | "tiktok";

export interface PlanAppDef {
  key: PlanAppKey;
  channel: SettingsChannelKey;
  /** Relative share of the budget when on. */
  weight: number;
  /** Cannot be created on yet. */
  unavailable?: boolean;
  /** Shown under "Messenger, Threads, WhatsApp Status, partner apps": off unless the merchant adds it. */
  minor?: boolean;
}

export const PLAN_APPS: readonly PlanAppDef[] = [
  { key: "instagram", channel: "meta", weight: 36 },
  { key: "facebook", channel: "meta", weight: 19 },
  { key: "messenger", channel: "meta", weight: 4, minor: true },
  { key: "threads", channel: "meta", weight: 3, minor: true },
  { key: "whatsapp_status", channel: "meta", weight: 3, minor: true },
  { key: "google_search", channel: "google", weight: 20 },
  { key: "google_shopping", channel: "google", weight: 10 },
  { key: "youtube", channel: "google", weight: 8 },
  { key: "linkedin", channel: "linkedin", weight: 15 },
  { key: "x", channel: "x", weight: 8 },
  // The api gives TikTok no share of the budget until it creates there (`APP_WEIGHT`), so none here: the page shows the split Start sends. Raise this with the api's.
  { key: "tiktok", channel: "tiktok", weight: 0 },
];

export function appDef(key: PlanAppKey): PlanAppDef {
  return PLAN_APPS.find((a) => a.key === key)!;
}

export type Connection = "connected" | "needs_reauth" | "absent";
export type ConnectionMap = Partial<Record<SettingsChannelKey, Connection>>;

// ── The plan ────────────────────────────────────────────────────────────────────────────

export interface PlanBrief {
  goal: PlanGoalKey;
  /** What the merchant typed. May be empty: a plan is still drafted from the goal alone. */
  text: string;
  /** Total budget, major units of the store currency. */
  budget?: number;
  /** An offer, in words. */
  offer?: string;
}

export interface PlanApp {
  on: boolean;
  /** Why Peakhour recommends it (or not): a fact about this plan, never a number it cannot source. */
  note?: string;
}

export type OverlapChoice = "pause_old" | "keep_both";

export interface CampaignPlan {
  id: string;
  name: string;
  brief: PlanBrief;
  /** `YYYY-MM-DD`. */
  startDate: string;
  endDate: string;
  /** Total budget, major units. */
  budget: number;
  currency: string;
  apps: Record<PlanAppKey, PlanApp>;
  /** Audience sets chosen under "Who sees it" (ids from the audience library). */
  audienceIds: string[];
  /** Creative ids chosen under "The ads". */
  creativeIds: string[];
  landingUrl: string;
  /** Move money between channels each week. */
  rebalance: boolean;
  /** Pause the campaign when a product's stock cover falls to this many days or fewer. */
  stockGuard: boolean;
  /** The cover, in days (1 to 60), the stock guard pauses at; the api answers 5 when none was set. */
  stockGuardDays?: number;
  /** The display name of the member who pressed Start, when the api can name one (a member of this org). Absent otherwise: the page then says nothing about who. */
  startedByName?: string;
  /** Hold out a region to measure what the ads caused. */
  holdout: boolean;
  /** Leave out people who bought in the last 30 days. The api's view always carries the boolean (an older plan reads false: it keeps what it was built with); a new plan has true, and a plan with no value yet sends none, so the api's default (on) stands. Applied by Start only, for shoppers who agreed to marketing; today only Instagram and Facebook (Meta) take the customer list, and every other channel says so. */
  excludeRecentBuyers?: boolean;
  overlap: OverlapChoice;
  /** Typed per-channel settings the merchant set, `channelSettings[channel][rowKey]`; the shape of a value is the row's `type` (channel-settings-spec.ts). */
  channelSettings: ChannelSettingsValues;
  /** Ids of the catalog products the plan is about. */
  productIds: string[];
  /** The region held out to measure what the ads caused; only read when `holdout` is on. */
  holdoutRegion?: PlanHoldoutRegion;
  /** The offer as kind, value and threshold, beside the words in `brief.offer`. */
  offer?: PlanOffer;
  /** A LinkedIn post to put money behind (a share or ugcPost id); only read when LinkedIn is on. */
  boostPostUrn?: string;
  /** The budget split between channels a draft chose from cost per result, whole percent; absent means the fixed weights. It counts only while its keys are exactly the channels that are on (`channelSharesFor`). */
  channelShares?: ChannelShares;
  /** Set when the weekly drafting schedule wrote this plan: Peakhour drafted it, free, from the store's data. */
  /** A weekly draft: its week and suggestion, and why it split the budget as it did (the api keeps it with the plan, so it survives a new tab). */
  draftedBy?: { week: string; suggestion: string; basis?: PlanDraftBasis };
  status: PlanStatus;
  /** When an unopened draft is dropped; set by the api. */
  abandonAt?: string;
  /** What Start did on each channel; absent until Start has run. */
  start?: PlanStart;
  /** The api's clock when it answered this read (ISO). With the moment the read arrived it gives the page the server's time, whatever the person's own clock says. */
  serverNow?: string;
  /** How the plan ended (spend, results, and the holdout comparison); absent until it has ended and been counted. */
  result?: PlanResult;
  createdAt: string;
  updatedAt: string;
}

export type ChannelShares = Partial<Record<SettingsChannelKey, number>>;
export type ChannelSettingsValues = Partial<Record<SettingsChannelKey, Record<string, SettingValue>>>;
export const OFFER_KINDS = ["none", "percent", "amount", "free_delivery_over"] as const;
export interface PlanOffer {
  kind: (typeof OFFER_KINDS)[number];
  /** Percent (1 to 90), or an amount in whole units of the plan's currency. */
  value?: number;
  /** The order total a free delivery starts at. */
  threshold?: number;
}
/** What a half-filled offer is still missing, in words for the inline hint; undefined when it is complete (or no offer). */
export function offerGap(o: PlanOffer | undefined): string | undefined {
  if (!o || o.kind === "none") return undefined;
  if (o.kind === "free_delivery_over") return typeof o.threshold === "number" && Number.isFinite(o.threshold) && o.threshold > 0 ? undefined : "Add the order total";
  if (typeof o.value !== "number" || !Number.isFinite(o.value) || !(o.value > 0)) return "Add the amount";
  if (o.kind === "percent" && o.value > 90) return "A percent offer is at most 90";
  return undefined;
}

export function completeOffer(o: PlanOffer | undefined): PlanOffer | undefined {
  return o && o.kind !== "none" && offerGap(o) === undefined ? o : undefined;
}

/** Start waits for the api's own pre-flight answer for the plan as saved: no answer, a failed read or a read in flight all keep it off. */
export function preflightBlocksStart(read: { isPending: boolean; isError: boolean; isFetching: boolean }): boolean {
  return read.isPending || read.isError || read.isFetching;
}

export interface PlanHoldoutRegion { country: string; regionKey: string; label: string }

export type PlanStatus = "draft" | "saved_paused" | "starting" | "started" | "start_failed" | "abandoned";

/** What happened on one channel when the plan was started. */
export type ChannelState = "started" | "created_paused" | "refused" | "needs" | "not_available" | "rolled_back" | "rollback_failed" | "skipped";

export interface PlanChannelResult {
  channel: SettingsChannelKey;
  state: ChannelState;
  code?: string;
  /** The reason, in the api's words. */
  message?: string;
  campaignId?: string;
  platformCampaignId?: string;
  reviewState?: string;
  budget?: number;
  /** Every campaign row the channel made (Google may make several); `campaignId` is the first. */
  campaignIds?: string[];
  /** The one place that fixes what the channel said, when the api knows it. */
  fix?: PlanFix;
  /** The api says this channel can be retried alone. */
  retryable?: boolean;
  /** Who is speaking in a refusal: the platform (its own error) or Peakhour (its own check). Absent for a channel that was not refused. */
  source?: "platform" | "peakhour";
}

/** Where a channel's refusal is fixed: a row of "Every channel setting", one of the plan's own sections, or the channel's connection. */
export interface PlanFix {
  target: "settings" | "landing" | "ads" | "dates" | "budget" | "goal" | "connect";
  settingKey?: string;
}

/** The held-back region against the rest, scaled by their sales before the plan. `incremental` and its interval exist only when `power` is "ok". */
export interface PlanHoldoutResult {
  regionKey: string;
  label: string;
  treated: number;
  control: number;
  scaledControl: number;
  incremental?: number;
  low?: number;
  high?: number;
  power: "ok" | "low";
  lowReason?: string;
}

/** What a plan did, written once after its end date. Spend and results are absent when they could not be read (never 0). */
export interface PlanResult {
  at: string;
  currency: string;
  spend?: number;
  results?: number;
  costPerResult?: number;
  holdout?: PlanHoldoutResult;
  holdoutNote?: string;
  summary: string;
}

/** One line of a plan's story: what a switch (stock pause, weekly move, overlap pause at Start, the result) did. */
export interface PlanEvent {
  id: string;
  kind: string;
  title: string;
  detail?: string;
  at: string;
  needsYou: boolean;
  /** Offered while the decision's 24 hours last and it has not been undone. */
  undoable: boolean;
  undone: boolean;
}

/** What Start did about leaving out recent buyers on one channel. A count of people, never an address. */
export interface PlanExclusion {
  channel: SettingsChannelKey;
  state: "applied" | "not_built" | "no_buyers" | "not_possible" | "failed" | "off";
  message: string;
  people?: number;
}

export interface PlanStart {
  at: string;
  /** ★The SERVER's cutoff for this Start (server time): the moment the api finalises a Start that never ended. The page judges it on the server's clock (`serverNow` of the same read), never a constant of its own. */
  deadline?: string;
  outcome: "in_progress" | "all_started" | "rolled_back" | "nothing_created" | "interrupted";
  /** Whether the held-back region was really kept free of ads (the api says so only when no live channel reached it). */
  holdoutKept?: boolean;
  channels: PlanChannelResult[];
  /** The recent-buyers exclusion, per channel. A plan that opted out gets an "off" row for every channel Start was asked about; absent only when Start did not get that far (or the plan is from before the field). */
  exclusions?: PlanExclusion[];
}

const MS_DAY = 86_400_000;

/** `YYYY-MM-DD` of a Date in UTC. */
export function isoDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Whole days from `a` to `b` inclusive of both ends (a plan that starts and ends on one day runs 1 day). */
export function planDays(startDate: string, endDate: string): number {
  const a = Date.parse(`${startDate}T00:00:00Z`);
  const b = Date.parse(`${endDate}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b) || b < a) return 0;
  return Math.round((b - a) / MS_DAY) + 1;
}

/** About what the plan spends a day. 0 when the dates are unusable. */
export function dailySpend(total: number, startDate: string, endDate: string): number {
  const days = planDays(startDate, endDate);
  if (!days || !(total > 0)) return 0;
  return Math.round((total / days) * 100) / 100;
}

/** The apps that are switched on and can be created on. */
export function activeApps(plan: Pick<CampaignPlan, "apps">): PlanAppKey[] {
  return PLAN_APPS.filter((a) => !a.unavailable && plan.apps[a.key]?.on).map((a) => a.key);
}

/**
 * The plan's own split between channels, or null when it does not apply: its keys must be EXACTLY the channels that are on and the percents must add to 100. Switch an app on or off and a stale
 * split is ignored (the fixed weights take over), never half-applied. The api's `sharesFor` is this rule; Start, the forecast and the preflight read the same one.
 */
export function channelSharesFor(shares: ChannelShares | undefined, allOn: readonly PlanAppKey[]): ChannelShares | null {
  if (!shares) return null;
  const on = budgeted(allOn);
  const channels = [...new Set(on.map((k) => appDef(k).channel))].sort();
  const keys = (Object.keys(shares) as SettingsChannelKey[]).sort();
  if (channels.length === 0 || keys.length !== channels.length || keys.some((k, i) => k !== channels[i])) return null;
  return keys.reduce((a, k) => a + (shares[k] ?? 0), 0) === 100 ? shares : null;
}

/** The apps that take a share of the budget: an app with no weight cannot be created on yet, and the api's `activeApps` leaves it out of every split (TikTok today). */
const budgeted = (on: readonly PlanAppKey[]): PlanAppKey[] => on.filter((k) => appDef(k).weight > 0);

/** `total` over `weights` (one entry per key), in whole units; the largest weight takes the rounding remainder so the parts add up to `total` exactly. */
function splitByWeights<K extends string>(total: number, keys: readonly K[], weights: readonly number[]): Record<K, number> {
  const out = {} as Record<K, number>;
  const sum = weights.reduce((a, b) => a + b, 0);
  let assigned = 0;
  let biggest = 0;
  keys.forEach((k, i) => {
    const part = Math.floor((total * weights[i]!) / sum);
    out[k] = part;
    assigned += part;
    if (weights[i]! > weights[biggest]!) biggest = i;
  });
  out[keys[biggest]!] = (out[keys[biggest]!] ?? 0) + (total - assigned);
  return out;
}

/**
 * Split `total` across the apps that are on, by weight, or by the plan's own channel split when it applies (then each channel gets its percent and its apps share that by weight).
 * The parts always add up to `total` exactly (the largest share takes the rounding remainder), so "the total stays the same" is true to the cent. Whole units; a plan under one unit per app gets 0 shares.
 */
export function splitBudget(total: number, allOn: readonly PlanAppKey[], shares?: ChannelShares): Record<string, number> {
  const out: Record<string, number> = {};
  const on = budgeted(allOn);
  if (!on.length || !(total > 0)) return out;
  const applied = channelSharesFor(shares, on);
  if (applied) {
    const channels = Object.keys(applied) as SettingsChannelKey[];
    const perChannel = splitByWeights(total, channels, channels.map((c) => applied[c] ?? 0));
    for (const c of channels) {
      const apps = on.filter((k) => appDef(k).channel === c);
      Object.assign(out, splitByWeights(perChannel[c], apps, apps.map((k) => Math.max(appDef(k).weight, 1))));
    }
    return out;
  }
  return splitByWeights(total, on, on.map((k) => Math.max(appDef(k).weight, 1)));
}

/** Percent share of each active app, summing to 100. */
export function sharePercents(total: number, on: readonly PlanAppKey[], shares?: ChannelShares): Record<string, number> {
  const parts = splitBudget(total, on, shares);
  const out: Record<string, number> = {};
  if (!(total > 0)) return out;
  let acc = 0;
  let biggest: string | null = null;
  for (const k of on) {
    out[k] = Math.round(((parts[k] ?? 0) / total) * 100);
    acc += out[k]!;
    if (biggest === null || (parts[k] ?? 0) > (parts[biggest] ?? 0)) biggest = k;
  }
  if (biggest && acc !== 100) out[biggest] = (out[biggest] ?? 0) + (100 - acc);
  return out;
}

/** What one settings channel gets: the sum of its apps' shares (Instagram and Facebook are one Meta campaign). */
export function channelBudget(plan: Pick<CampaignPlan, "apps" | "budget"> & { channelShares?: ChannelShares }, channel: SettingsChannelKey): number {
  const on = activeApps(plan);
  const parts = splitBudget(plan.budget, on, plan.channelShares);
  return on.filter((k) => settingsChannelForApp(k) === channel).reduce((s, k) => s + (parts[k] ?? 0), 0);
}

/** The channels a plan creates something on. */
export function activeChannels(plan: Pick<CampaignPlan, "apps">): SettingsChannelKey[] {
  const set = new Set<SettingsChannelKey>();
  for (const k of activeApps(plan)) {
    const c = settingsChannelForApp(k);
    if (c) set.add(c);
  }
  return [...set];
}

// ── Turning the brief into a first draft ──────────────────────────────────────────────

/** A short name from the brief: the product part when it names one, else the goal. */
export function planName(brief: PlanBrief): string {
  const t = brief.text.trim();
  if (t) {
    const stripped = t.replace(/^(sell|promote|get|market|boost|bring back|win back|increase|grow)\s+/i, "").replace(/\s+(to|in|before|by|until|till)\s+.*$/i, "").trim();
    const name = (stripped || t).slice(0, 60);
    return name.charAt(0).toUpperCase() + name.slice(1);
  }
  return goalByKey(brief.goal).label;
}

export interface DraftOptions {
  id: string;
  now: Date;
  currency: string;
  connections: ConnectionMap;
  /** A starting budget when the brief gives none (for example what is left of the monthly limit). Whole units. */
  fallbackBudget?: number;
  /** The business's website, for "Where people land". */
  landingUrl?: string;
  /** Today to the end date when the brief gives none: days. */
  defaultDays?: number;
  endDate?: string;
}

/**
 * The first draft of a plan. Apps are recommended for the goal and switched on only when they are connected; every other app starts
 * off with the reason. Numbers Peakhour cannot source (forecast, limit per order) are not invented here: the page says so.
 */
export function draftPlan(brief: PlanBrief, o: DraftOptions): CampaignPlan {
  const goal = goalByKey(brief.goal);
  const start = isoDay(o.now);
  const end = o.endDate ?? isoDay(new Date(o.now.getTime() + ((o.defaultDays ?? 14) - 1) * MS_DAY));
  const apps = {} as Record<PlanAppKey, PlanApp>;
  for (const def of PLAN_APPS) {
    const conn = o.connections[def.channel] ?? "absent";
    if (def.unavailable) {
      apps[def.key] = { on: false, note: "Not available yet" };
    } else if (goal.recommend.includes(def.key) && conn !== "absent") {
      apps[def.key] = { on: true, note: `Recommended for "${goal.label.toLowerCase()}"` };
    } else if (conn === "absent") {
      apps[def.key] = { on: false, note: "Not connected yet" };
    } else {
      apps[def.key] = { on: false, note: def.minor ? "Not recommended: tap to add it" : "Not recommended for this goal. You can turn it on" };
    }
  }
  const iso = o.now.toISOString();
  return {
    id: o.id,
    name: planName(brief),
    brief,
    startDate: start,
    endDate: end,
    budget: Math.max(0, Math.round(brief.budget ?? o.fallbackBudget ?? 0)),
    currency: o.currency,
    apps,
    audienceIds: [],
    creativeIds: [],
    landingUrl: o.landingUrl ?? "",
    rebalance: true,
    stockGuard: true,
    holdout: false,
    excludeRecentBuyers: true,
    overlap: "pause_old",
    channelSettings: {},
    productIds: [],
    status: "draft",
    createdAt: iso,
    updatedAt: iso,
  };
}

/** Switch one app on or off. Returns a new plan; the total never changes (shares are recomputed from it). */
export function toggleApp(plan: CampaignPlan, key: PlanAppKey, on: boolean): CampaignPlan {
  if (appDef(key).unavailable) return plan;
  // `updatedAt` is the server's stamp (the save's precondition): an edit never moves it.
  return { ...plan, apps: { ...plan.apps, [key]: { ...plan.apps[key], on } } };
}

// ── What the plan says in words (spend lines) ────────────────────────────────────────

/** One line for the Start confirm: daily and total spend, where, until when. No figure when the plan has no budget. */
export function startSummary(plan: CampaignPlan, money: (n: number) => string, appName: (k: PlanAppKey) => string): string {
  const apps = activeApps(plan).map(appName);
  const where = apps.length > 1 ? `${apps.slice(0, -1).join(", ")} and ${apps[apps.length - 1]}` : (apps[0] ?? "no channel yet");
  const daily = dailySpend(plan.budget, plan.startDate, plan.endDate);
  return `It starts spending on ${where}: about ${money(daily)} a day and never more than ${money(plan.budget)} in all.`;
}

// ── Pre-flight ──────────────────────────────────────────────────────────────────────────

export type PreflightState = "ok" | "warn" | "fail" | "unknown";

export interface PreflightCheck {
  id: string;
  state: PreflightState;
  text: string;
  detail?: string;
}

/** What `GET /v1/growth/plans/:id/preflight` answers: the checks the api ran on the SAVED plan. */
export interface PreflightAnswer {
  checks: Array<{ id: string; state: PreflightState; text: string; detail?: string; channel?: SettingsChannelKey; code?: string }>;
  summary: { clear: number; total: number; blocking: number };
  asOf: string;
}

/**
 * The api's checks as the page shows them. A check the api could not make arrives as `unknown`, and stays `unknown` here (never a pass).
 * A state the page does not know is shown as `unknown` too.
 */
export function preflight(answer: PreflightAnswer | undefined): PreflightCheck[] {
  const states: readonly PreflightState[] = ["ok", "warn", "fail", "unknown"];
  return (answer?.checks ?? []).map((c) => ({
    id: c.id,
    state: states.includes(c.state) ? c.state : "unknown",
    text: c.text,
    ...(c.detail ? { detail: c.detail } : {}),
  }));
}

/** "N of M clear": unknown checks are not counted as clear. */
export function preflightSummary(checks: readonly PreflightCheck[]): { clear: number; total: number; blocking: number } {
  return { clear: checks.filter((c) => c.state === "ok").length, total: checks.length, blocking: checks.filter((c) => c.state === "fail").length };
}

// ── What is still not written by this page ─────────────────────────────────────────────

export interface PlanApiGap {
  row: string;
  block: string;
  need: string;
}

/** Blocks with no endpoint yet. The pages render these through the shared "Not available yet" state. */
export const PLAN_API_GAPS: Record<string, PlanApiGap> = {
};

// ── The sentence's fields, applied to a plan ─────────────────────────────────────────────

/** What `POST /plans/words` answers: only the fields the sentence gave. */
export interface PlanWordsFields {
  goal?: PlanGoalKey;
  name?: string;
  budget?: number;
  offer?: string;
  startDate?: string;
  endDate?: string;
  appsOn?: PlanAppKey[];
  appsOff?: PlanAppKey[];
}

export interface PlanWordsAnswer {
  fields: PlanWordsFields;
  restatement: string;
  charged: boolean;
}

/** The plan with a sentence's fields applied. Only what was given changes; TikTok stays off; the total is the sentence's budget when it gave one. */
export function applyWords(plan: CampaignPlan, f: PlanWordsFields): CampaignPlan {
  let next: CampaignPlan = { ...plan };
  if (f.goal) next = { ...next, brief: { ...next.brief, goal: f.goal } };
  if (f.name) next = { ...next, name: f.name };
  if (typeof f.budget === "number" && f.budget >= 0) next = { ...next, budget: Math.round(f.budget), brief: { ...next.brief, budget: Math.round(f.budget) } };
  if (f.offer !== undefined) next = { ...next, brief: { ...next.brief, offer: f.offer } };
  if (f.startDate) next = { ...next, startDate: f.startDate };
  if (f.endDate) next = { ...next, endDate: f.endDate };
  for (const k of f.appsOn ?? []) next = toggleApp(next, k, true);
  for (const k of f.appsOff ?? []) next = toggleApp(next, k, false);
  if (next.endDate < next.startDate) next = { ...next, endDate: next.startDate };
  return withoutStrandedBoostPost(next);
}

/** The settings channels a page link may name in `?channel=`. */
export const FOCUS_CHANNELS: readonly SettingsChannelKey[] = ["meta", "google", "linkedin", "x"];

export function focusChannelFrom(raw: string | null | undefined): SettingsChannelKey | null {
  return FOCUS_CHANNELS.find((c) => c === raw) ?? null;
}

/** A plan that starts from one channel (the LinkedIn boost): that channel's main app is on when the account is connected, whatever the goal recommended. */
export function withFocusChannel(plan: CampaignPlan, channel: SettingsChannelKey | null, connections: ConnectionMap | null | undefined): CampaignPlan {
  if (!channel || connections?.[channel] !== "connected") return plan;
  const app = PLAN_APPS.find((a) => a.channel === channel && !a.unavailable && !a.minor);
  return app ? toggleApp(plan, app.key, true) : plan;
}

/**
 * A plan that boosts one chosen Facebook or Instagram post (the link from a channel page): the post is the plan's Instagram and Facebook `boost_post` setting, and the app it
 * is on is switched on. Only for the Boost a post goal: the api refuses a post on any other goal.
 */
export function withMetaBoostPost(plan: CampaignPlan, post: { id: string } | null): CampaignPlan {
  if (!post || plan.brief.goal !== "boost_post") return plan;
  const on = toggleApp(plan, metaPostKind(post.id), true);
  // Only the id is saved. A link's own `label` is never trusted into the plan: the page shows the post's words as Meta returned them.
  return { ...on, channelSettings: { ...on.channelSettings, meta: { ...on.channelSettings.meta, boost_post: { id: post.id } } } };
}

/**
 * A post to boost goes with the Boost a post goal alone (the api refuses it on any other goal), so a plan whose goal is anything else keeps no chosen post. Whatever changes the
 * goal (the goal picker, a sentence) passes the plan through here, so a post chosen before the change is not left behind where the plan can no longer show or clear it.
 */
export function withoutStrandedBoostPost(plan: CampaignPlan): CampaignPlan {
  const meta = plan.channelSettings.meta;
  if (plan.brief.goal === "boost_post" || !meta || meta.boost_post === undefined) return plan;
  const rest = Object.fromEntries(Object.entries(meta).filter(([k]) => k !== "boost_post"));
  return { ...plan, channelSettings: { ...plan.channelSettings, meta: rest } };
}

/** The apps a connection map lets the sentence name: only channels that are connected. */
export function connectedChannels(connections: ConnectionMap | null | undefined): SettingsChannelKey[] {
  if (!connections) return [];
  return (Object.keys(connections) as SettingsChannelKey[]).filter((c) => connections[c] === "connected");
}

// ── What Start did, in words ────────────────────────────────────────────────────────────

/** The merchant's name for a settings channel (Instagram and Facebook are one Meta campaign). */
export const CHANNEL_WORDS: Record<SettingsChannelKey, string> = { meta: "Instagram and Facebook", google: "Google", linkedin: "LinkedIn", x: "X", tiktok: "TikTok" };

/** One word per channel state, with a tone for the pill; the word always carries the meaning, never the colour. */
export function channelStateWord(state: ChannelState): { word: string; tone: "ok" | "med" | "crit" | "high" } {
  switch (state) {
    case "started": return { word: "Started", tone: "ok" };
    case "created_paused": return { word: "Created, paused", tone: "med" };
    case "refused": return { word: "Refused", tone: "crit" };
    case "needs": return { word: "Needs something", tone: "high" };
    case "not_available": return { word: "Not available yet", tone: "med" };
    case "rolled_back": return { word: "Rolled back", tone: "med" };
    case "rollback_failed": return { word: "Still needs pausing", tone: "crit" };
    case "skipped": return { word: "Not tried", tone: "med" };
  }
}

/** The headline for what Start did: what exists and what spends, in one sentence. */
export function startHeadline(outcome: PlanStart["outcome"]): string {
  switch (outcome) {
    case "in_progress": return "Your campaign is being started. This page updates when each channel answers.";
    case "all_started": return "Your campaign is created on every channel you chose.";
    case "rolled_back": return "One channel could not start, so everything made was paused. Nothing is spending.";
    case "nothing_created": return "Nothing was created and nothing is spending. Fix what each channel needs, then start again.";
    case "interrupted": return "Start was interrupted before it finished. What was made is listed below; start again to finish the rest.";
  }
}

// ── Reads that may have nothing to say ─────────────────────────────────────────────────

export interface ProfitGuardAnswer {
  limitPerOrder: number | null;
  /** What Peakhour aims to pay for one order (75% of the limit); absent or null where the limit is. */
  aimPerOrder?: number | null;
  currency: string;
  reason?: "no_store" | "no_orders" | "no_costs" | "fees_exceed_margin";
  basis?: { windowDays: number; orders: number; revenue: number; /** The product margin before the payment fee. */ margin: number; /** The margin after the payment fee; the limit comes from this. */ netMargin?: number; /** The payment fee over the window, in money; 0 when unset. */ feeTotal?: number; uncostedShare: number; /** Revenue per order. */ averageOrder?: number | null; /** What the products on an average order cost. */ costPerOrder?: number | null; /** The store's payment fee in percent, taken off the limit; null when the merchant has not set it. */ paymentFeePct?: number | null };
}

/** One of the plan's products and its days of stock left (`GET /v1/growth/plans/:id/cover`). `daysOfCover` is null with no sales to measure by; `stockKnown` false means the store does not count it. */
export interface PlanCoverProduct {
  id: string;
  title: string;
  daysOfCover: number | null;
  inStock: boolean;
  stockKnown: boolean;
  unitsSold: number;
  /** ★The api's own verdict (the stock guard pauses by it): out of stock, or under the guard's days while the guard is on. The page keeps no rule of its own. */
  atRisk: boolean;
}

/** One audience's size on one channel: a count, under the platform's minimum, not published by the channel, or not counted yet. */
export type PlanReachRead = { kind: "count"; value: number } | { kind: "below_floor" } | { kind: "unsupported" } | { kind: "unknown" };
export interface PlanAudienceRead { id: string; name: string; /** `not_found` for a deleted id or one that is not an id at all; the api answers an entry for every id it was asked about. */ state?: "ok" | "not_found"; reads: Array<{ channel: string; reach: PlanReachRead }> }
/** The occasion the plan ends near and the last day an order can arrive for it (null when the shipping policy has no delivery days: `missing` says which fact). */
export interface PlanShipBy { occasion: { key: string; name: string; date: string }; shipBy: string | null; dispatchDays: number | null; deliveryDays: number | null; runsPastShipBy: boolean; missing?: string }
export interface PlanFactsAnswer { shipBy: PlanShipBy | null; shipByFailed: boolean; audiences: PlanAudienceRead[]; audiencesFailed: boolean }

export interface PlanCoverAnswer {
  thresholdDays: number;
  guardOn: boolean;
  products: PlanCoverProduct[];
  /** Product ids the plan holds that the catalog no longer does. */
  missing: string[];
}

export interface ForecastRange {
  low: number;
  high: number;
}

export interface ForecastAnswer {
  estimated: true;
  results: ForecastRange | null;
  sales: (ForecastRange & { currency: string }) | null;
  reason?: "no_budget" | "no_channels" | "no_history";
  basedOn: Array<{ channel: SettingsChannelKey; campaigns: number; results: number; spend: number }>;
  unmeasured: SettingsChannelKey[];
}

/** Why the limit per order is not shown, in a sentence. */
export function profitGuardReason(r: ProfitGuardAnswer["reason"]): string {
  switch (r) {
    case "no_store": return "Connect your store, and Peakhour works the limit out from your own margin.";
    case "no_orders": return "Your store has no recent orders to work it out from.";
    case "fees_exceed_margin": return "Your payment fees take all of what is left after what your products cost, so there is no limit per order to work out.";
    case "no_costs": return "Your products have no cost recorded, so the margin per order cannot be worked out.";
    default: return "It cannot be worked out just now.";
  }
}

/** Why a forecast is not shown, in a sentence. */
export function forecastReason(r: ForecastAnswer["reason"]): string {
  switch (r) {
    case "no_budget": return "Set a budget to see what to expect.";
    case "no_channels": return "Turn on a channel to see what to expect.";
    default: return "There are not enough results from your own past campaigns on these channels to estimate from.";
  }
}

// ── The server ────────────────────────────────────────────────────────────────────────

/** A plan as it is saved: the server owns the id, status (but draft / saved paused), dates of change, abandon time and start result. */
export type PlanBody = Omit<CampaignPlan, "id" | "status" | "abandonAt" | "start" | "createdAt" | "updatedAt" | "draftedBy"> & { status: "draft" | "saved_paused" };

export function planToBody(plan: CampaignPlan): PlanBody {
  const offer = plan.brief.offer?.trim();
  const briefRest: PlanBrief = { goal: plan.brief.goal, text: plan.brief.text, ...(plan.brief.budget !== undefined ? { budget: plan.brief.budget } : {}) };
  const body: PlanBody = {
    name: plan.name,
    brief: offer ? { ...briefRest, offer } : briefRest,
    startDate: plan.startDate,
    endDate: plan.endDate,
    budget: plan.budget,
    currency: plan.currency,
    apps: plan.apps,
    audienceIds: plan.audienceIds,
    creativeIds: plan.creativeIds,
    landingUrl: plan.landingUrl,
    rebalance: plan.rebalance,
    stockGuard: plan.stockGuard,
    ...(plan.stockGuardDays !== undefined ? { stockGuardDays: plan.stockGuardDays } : {}),
    holdout: plan.holdout,
    // ★SENT ONLY WHEN THE PLAN HAS A VALUE (the person's choice, or the api's own boolean): a draft the api made without the field is not turned OFF by a save, the api's default (on for a new plan) stands.
    ...(plan.excludeRecentBuyers !== undefined ? { excludeRecentBuyers: plan.excludeRecentBuyers } : {}),
    overlap: plan.overlap,
    channelSettings: plan.channelSettings,
    productIds: plan.productIds,
    status: plan.status === "saved_paused" ? "saved_paused" : "draft",
  };
  const urn = plan.boostPostUrn?.trim();
  if (urn) body.boostPostUrn = urn;
  if (plan.channelShares && Object.keys(plan.channelShares).length > 0) body.channelShares = plan.channelShares;
  // The held-back region is the business's own running holdout, chosen by Start; the page never sends one.
  const offerOk = completeOffer(plan.offer);
  if (offerOk) body.offer = offerOk;
  return body;
}

export type StartOutcome = { outcome: PlanStart["outcome"]; status: PlanStatus; plan?: CampaignPlan };

/** One of the four suggestions on New campaign: its one fact, and what tapping it puts in the box. */
export interface PlanSuggestion {
  key: string;
  kind: "occasion" | "best_seller" | "rising" | "channel" | "best_post" | "leads";
  title: string;
  text: string;
  goal: PlanGoalKey;
  /** The fact, from the store's own data (or our own occasion calendar), in plain words. */
  fact: string;
  source: { label: string };
  productIds?: string[];
  focusChannel?: SettingsChannelKey;
  endDate?: string;
}
export interface PlanSuggestionsAnswer {
  suggestions: PlanSuggestion[];
  /** What could not be read, in plain words, when it left the list short. */
  gaps: string[];
}
/** How a draft was worked out: the split, the budget, and what could not be read. Free to show; nothing here is a price. */
export interface PlanDraftBasis {
  split: string;
  budget: string;
  gaps: string[];
}
export interface PlanDraftAnswer {
  /** Unsaved: the id is "new". The page saves it with `planApi.create`. */
  plan: CampaignPlan;
  basis: PlanDraftBasis;
  suggestion?: { key: string; fact: string };
}
export interface PlanDraftRequest {
  goal: PlanGoalKey;
  text: string;
  budget?: number;
  offer?: string;
  currency: string;
  /** The person's own day, used by the api only when the business has no time zone. */
  today?: string;
  suggestionKey?: string;
  focusChannel?: SettingsChannelKey;
  /** What the tapped suggestion chose: the draft is about these products and runs on these days. */
  productIds?: string[];
  startDate?: string;
  endDate?: string;
}

const BASE = "/v1/growth/plans";

export const planApi = {
  list: () => api.get<{ plans: CampaignPlan[] }>(BASE),
  get: (id: string) => api.get<{ plan: CampaignPlan }>(`${BASE}/${encodeURIComponent(id)}`),
  create: (plan: CampaignPlan | PlanBody) => api.post<{ plan: CampaignPlan }>(BASE, "id" in plan ? planToBody(plan) : plan),
  /** ONE setting, written alone and atomically (`PATCH /plans/:id/setting`), so a save never rewrites what the plan page saved. `value` undefined clears it. */
  setSetting: (id: string, channel: SettingsChannelKey, key: string, value: unknown) => api.patch<{ plan: CampaignPlan }>(`${BASE}/${encodeURIComponent(id)}/setting`, { channel, key, ...(value !== undefined ? { value } : {}) }),
  /** ★FUP (K11 r2): carries `updatedAt`, the server's stamp the page loaded. A plan changed since (Ask's PATCH, another tab) answers 409 PLAN_CHANGED instead of being overwritten. */
  update: (plan: CampaignPlan) => api.put<{ plan: CampaignPlan }>(`${BASE}/${encodeURIComponent(plan.id)}`, { ...planToBody(plan), updatedAt: plan.updatedAt }),
  remove: (id: string) => api.delete<{ deleted: boolean }>(`${BASE}/${encodeURIComponent(id)}`),
  /** A priced task: the signed quote travels as `x-peaks-quote`, one key per click. */
  words: (body: { text: string; currency: string; planId?: string; connectedChannels?: SettingsChannelKey[] }, quoteToken?: string) =>
    api.post<PlanWordsAnswer>(`${BASE}/words`, body, { ...newActionKey(), ...(quoteToken ? { "x-peaks-quote": quoteToken } : {}) }),
  /** A free draft from the store's own data (sales, ad results, posts, occasions). Nothing is saved or charged. */
  draft: (body: PlanDraftRequest) => api.post<PlanDraftAnswer>(`${BASE}/draft`, body),
  /** Up to four suggestions, each with its one fact. */
  suggestions: (currency: string, today: string) => api.get<PlanSuggestionsAnswer>(`${BASE}/suggestions`, { currency, today }),
  profitGuard: (currency: string) => api.get<ProfitGuardAnswer>(`${BASE}/profit-guard`, { currency }),
  forecast: (id: string) => api.get<ForecastAnswer>(`${BASE}/${encodeURIComponent(id)}/forecast`),
  /** The plan's products by name, with days of stock left. Reads only. */
  cover: (id: string) => api.get<PlanCoverAnswer>(`${BASE}/${encodeURIComponent(id)}/cover`),
  facts: (id: string) => api.get<PlanFactsAnswer>(`${BASE}/${encodeURIComponent(id)}/facts`),
  /** Every setting each channel offers; the b2c holds no copy. */
  settingsSpec: () => api.get<SettingsSpecAnswer>(`${BASE}/settings-spec`),
  /** What Start would find, read from the saved plan. */
  preflight: (id: string) => api.get<PreflightAnswer>(`${BASE}/${encodeURIComponent(id)}/preflight`),
  start: (id: string) => api.post<StartOutcome>(`${BASE}/${encodeURIComponent(id)}/start`, undefined, newActionKey()),
  /** The plan's story, newest first: stock pauses, weekly moves, older campaigns paused at Start, the result. */
  events: (id: string) => api.get<{ events: PlanEvent[] }>(`${BASE}/${encodeURIComponent(id)}/events`),
  /** Undo one change within its 24 hours (it can restart spend: owner or admin). */
  undoEvent: (id: string, eventId: string) => api.post<{ reverted: number }>(`${BASE}/${encodeURIComponent(id)}/events/${encodeURIComponent(eventId)}/undo`, undefined, newActionKey()),
  /** Retry ONE channel of a start that did not finish (the same route and role gate as Start). */
  retryChannel: (id: string, channel: SettingsChannelKey) => api.post<StartOutcome>(`${BASE}/${encodeURIComponent(id)}/start`, { channel }, newActionKey()),
};

/** What the api said when a sentence needs a question back: the question itself. Undefined for any other error. */
export function planUnclearQuestion(err: unknown): string | undefined {
  if (!(err instanceof ApiError) || err.code !== "PLAN_UNCLEAR") return undefined;
  const q = (err.details as { question?: unknown } | undefined)?.question;
  return typeof q === "string" && q.trim() !== "" ? q : err.message;
}
