/**
 * The campaign builder's adapter: one plan, saved on the server (CA-1), changed in words (CA-2), checked against the store's own margin (CA-4) and history (CA-6),
 * and started once on every chosen channel by the api (CA-3), which rolls everything back when one channel refuses.
 *
 * What this module holds: the plan's types and the pure maths the page shows while a person edits (budget split, daily spend, pre-flight, applying the words'
 * fields), and `planApi`, the one place that calls `/v1/growth/plans`. Nothing here invents a number: a limit or a forecast the api cannot source arrives as
 * null with a reason, and the page says "Not available yet".
 */

import { api, ApiError, newActionKey } from "@/lib/api";
import { settingsChannelForApp, type SettingsChannelKey } from "@/lib/channel-settings-spec";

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
  { key: "orders", label: "More orders", result: "orders", objectives: { meta: "Sales", google: "Sales", linkedin: "Website conversions", x: "Website traffic", tiktok: "Sales" }, recommend: ["instagram", "facebook", "google_search", "google_shopping"] },
  { key: "leads", label: "More leads", result: "leads", objectives: { meta: "Leads", google: "Leads", linkedin: "Lead generation", x: "Website traffic", tiktok: "Lead generation" }, recommend: ["linkedin", "facebook", "instagram", "google_search"] },
  { key: "win_back", label: "Bring back customers", result: "orders", objectives: { meta: "Sales", google: "Sales", linkedin: "Website conversions", x: "Website traffic", tiktok: "Sales" }, recommend: ["instagram", "facebook", "google_search"] },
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
  { key: "tiktok", channel: "tiktok", weight: 0, unavailable: true },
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
  /** End early on low stock. */
  stockGuard: boolean;
  /** Hold out a region to measure what the ads caused. */
  holdout: boolean;
  overlap: OverlapChoice;
  /** Text overrides per setting row, key `<channel>.<rowKey>`. */
  overrides: Record<string, string>;
  /** A LinkedIn post to put money behind (a share or ugcPost id); only read when LinkedIn is on. */
  boostPostUrn?: string;
  status: PlanStatus;
  /** When an unopened draft is dropped; set by the api. */
  abandonAt?: string;
  /** What Start did on each channel; absent until Start has run. */
  start?: PlanStart;
  createdAt: string;
  updatedAt: string;
}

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
}

export interface PlanStart {
  at: string;
  outcome: "all_started" | "rolled_back" | "nothing_created";
  channels: PlanChannelResult[];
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
 * Split `total` across the apps that are on, by weight. The parts always add up to `total` exactly (the largest share takes the
 * rounding remainder), so "the total stays the same" is true to the cent. Whole units; a plan under one unit per app gets 0 shares.
 */
export function splitBudget(total: number, on: readonly PlanAppKey[]): Record<string, number> {
  const out: Record<string, number> = {};
  if (!on.length || !(total > 0)) return out;
  const weights = on.map((k) => Math.max(appDef(k).weight, 1));
  const sum = weights.reduce((a, b) => a + b, 0);
  let assigned = 0;
  let biggest = 0;
  on.forEach((k, i) => {
    const part = Math.floor((total * weights[i]!) / sum);
    out[k] = part;
    assigned += part;
    if (weights[i]! > weights[biggest]!) biggest = i;
  });
  out[on[biggest]!] = (out[on[biggest]!] ?? 0) + (total - assigned);
  return out;
}

/** Percent share of each active app, summing to 100. */
export function sharePercents(total: number, on: readonly PlanAppKey[]): Record<string, number> {
  const parts = splitBudget(total, on);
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
export function channelBudget(plan: Pick<CampaignPlan, "apps" | "budget">, channel: SettingsChannelKey): number {
  const on = activeApps(plan);
  const parts = splitBudget(plan.budget, on);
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
    overlap: "pause_old",
    overrides: {},
    status: "draft",
    createdAt: iso,
    updatedAt: iso,
  };
}

/** Switch one app on or off. Returns a new plan; the total never changes (shares are recomputed from it). */
export function toggleApp(plan: CampaignPlan, key: PlanAppKey, on: boolean): CampaignPlan {
  if (appDef(key).unavailable) return plan;
  return { ...plan, apps: { ...plan.apps, [key]: { ...plan.apps[key], on } }, updatedAt: new Date().toISOString() };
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

export interface PreflightContext {
  connections: ConnectionMap;
  /** The api's verdict on the advertising declaration; undefined when it could not be read. */
  declaration?: "ok" | "missing" | "superseded" | "incomplete" | "unknown";
  /** Left in the monthly limit, in the plan's currency; null when it could not be read. */
  monthlyLeft: number | null;
  /** Campaigns already running on the channels this plan uses (real read), for the overlap check. */
  overlapping: Array<{ id: string; name: string; channel: SettingsChannelKey }>;
  /** Approved creatives per settings channel (real read). */
  approvedCreativesByChannel: Partial<Record<SettingsChannelKey, number>> | null;
}

/**
 * The checks that can be made from real reads. A check Peakhour cannot make yet (stock, ad sizes, link speed) is listed as `unknown`
 * with the words "Not checked yet", never as a pass.
 */
export function preflight(plan: CampaignPlan, ctx: PreflightContext, money: (n: number) => string): PreflightCheck[] {
  const checks: PreflightCheck[] = [];
  const channels = activeChannels(plan);

  if (!channels.length) checks.push({ id: "channels", state: "fail", text: "Turn on at least one channel", detail: "A plan with no channel has nowhere to run." });
  for (const c of channels) {
    const conn = ctx.connections[c] ?? "absent";
    if (conn === "absent") checks.push({ id: `connect:${c}`, state: "fail", text: `${c === "meta" ? "Instagram and Facebook" : c === "google" ? "Google" : c === "linkedin" ? "LinkedIn" : "X"} is not connected`, detail: "Connect the account in Connected accounts, or turn the channel off." });
    else if (conn === "needs_reauth") checks.push({ id: `connect:${c}`, state: "warn", text: `${c === "meta" ? "Instagram and Facebook" : c === "google" ? "Google" : c === "linkedin" ? "LinkedIn" : "X"} needs to be reconnected`, detail: "The connection has expired. Reconnect it in Connected accounts before you start." });
  }

  if (!(plan.budget > 0)) checks.push({ id: "budget", state: "fail", text: "Set a budget", detail: "A budget above zero is needed to start." });
  if (planDays(plan.startDate, plan.endDate) === 0) checks.push({ id: "dates", state: "fail", text: "The end date is before the start date" });

  if (ctx.declaration === "ok") checks.push({ id: "declaration", state: "ok", text: "Advertising declaration on file" });
  else if (ctx.declaration === "unknown" || ctx.declaration === undefined) checks.push({ id: "declaration", state: "unknown", text: "Advertising declaration: could not be checked just now" });
  else checks.push({ id: "declaration", state: "fail", text: "Advertising declaration needed", detail: ctx.declaration === "missing" ? "Make the declaration in Settings before ads can start." : "The declaration needs confirming again in Settings." });

  if (ctx.monthlyLeft === null) checks.push({ id: "limit", state: "unknown", text: "Monthly limit: could not be read just now" });
  else if (plan.budget <= ctx.monthlyLeft) checks.push({ id: "limit", state: "ok", text: "Inside your monthly limit", detail: `${money(plan.budget)} of the ${money(ctx.monthlyLeft)} left this month` });
  else checks.push({ id: "limit", state: "fail", text: "Above your monthly limit", detail: `${money(plan.budget)} is more than the ${money(ctx.monthlyLeft)} left this month. Lower the budget or change the limit in Settings.` });

  if (ctx.approvedCreativesByChannel) {
    const missing = channels.filter((c) => (ctx.approvedCreativesByChannel?.[c] ?? 0) === 0);
    if (missing.length) checks.push({ id: "creatives", state: "warn", text: "No approved ad for every channel yet", detail: "Approve one in Ad creatives, or Peakhour writes one for you to approve." });
    else if (channels.length) checks.push({ id: "creatives", state: "ok", text: "Every channel has an approved ad" });
  } else {
    checks.push({ id: "creatives", state: "unknown", text: "Approved ads: could not be read just now" });
  }

  for (const o of ctx.overlapping.slice(0, 3)) {
    checks.push({ id: `overlap:${o.id}`, state: "warn", text: `Overlaps "${o.name}"`, detail: "Both would show to the same people and could bid against each other." });
  }

  checks.push({ id: "stock", state: "unknown", text: "Stock for the whole campaign: not checked yet" });
  checks.push({ id: "sizes", state: "unknown", text: "Ad sizes for every place: not checked yet" });
  return checks;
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
  settings_write: { row: "CA-10..CA-15", block: "Campaign settings", need: "write the settings the channel allows after launch (only name, budget, countries, age and dates are written today)" },
  changes: { row: "CA-15", block: "Changes", need: "a who-changed-what log with 24 hour undo" },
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
  return next;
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
    case "all_started": return "Your campaign is created on every channel you chose.";
    case "rolled_back": return "One channel could not start, so everything made was paused. Nothing is spending.";
    case "nothing_created": return "Nothing was created and nothing is spending. Fix what each channel needs, then start again.";
  }
}

// ── Reads that may have nothing to say ─────────────────────────────────────────────────

export interface ProfitGuardAnswer {
  limitPerOrder: number | null;
  currency: string;
  reason?: "no_store" | "no_orders" | "no_costs";
  basis?: { windowDays: number; orders: number; revenue: number; margin: number; uncostedShare: number };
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
export type PlanBody = Omit<CampaignPlan, "id" | "status" | "abandonAt" | "start" | "createdAt" | "updatedAt"> & { status: "draft" | "saved_paused" };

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
    holdout: plan.holdout,
    overlap: plan.overlap,
    overrides: plan.overrides,
    status: plan.status === "saved_paused" ? "saved_paused" : "draft",
  };
  const urn = plan.boostPostUrn?.trim();
  if (urn) body.boostPostUrn = urn;
  return body;
}

export type StartOutcome = { outcome: PlanStart["outcome"]; status: PlanStatus; plan?: CampaignPlan };

const BASE = "/v1/growth/plans";

export const planApi = {
  list: () => api.get<{ plans: CampaignPlan[] }>(BASE),
  get: (id: string) => api.get<{ plan: CampaignPlan }>(`${BASE}/${encodeURIComponent(id)}`),
  create: (plan: CampaignPlan | PlanBody) => api.post<{ plan: CampaignPlan }>(BASE, "id" in plan ? planToBody(plan) : plan),
  update: (plan: CampaignPlan) => api.put<{ plan: CampaignPlan }>(`${BASE}/${encodeURIComponent(plan.id)}`, planToBody(plan)),
  remove: (id: string) => api.delete<{ deleted: boolean }>(`${BASE}/${encodeURIComponent(id)}`),
  /** A priced task: the signed quote travels as `x-peaks-quote`, one key per click. */
  words: (body: { text: string; currency: string; planId?: string; connectedChannels?: SettingsChannelKey[] }, quoteToken?: string) =>
    api.post<PlanWordsAnswer>(`${BASE}/words`, body, { ...newActionKey(), ...(quoteToken ? { "x-peaks-quote": quoteToken } : {}) }),
  profitGuard: (currency: string) => api.get<ProfitGuardAnswer>(`${BASE}/profit-guard`, { currency }),
  forecast: (id: string) => api.get<ForecastAnswer>(`${BASE}/${encodeURIComponent(id)}/forecast`),
  start: (id: string) => api.post<StartOutcome>(`${BASE}/${encodeURIComponent(id)}/start`, undefined, newActionKey()),
};

/** What the api said when a sentence needs a question back: the question itself. Undefined for any other error. */
export function planUnclearQuestion(err: unknown): string | undefined {
  if (!(err instanceof ApiError) || err.code !== "PLAN_UNCLEAR") return undefined;
  const q = (err.details as { question?: unknown } | undefined)?.question;
  return typeof q === "string" && q.trim() !== "" ? q : err.message;
}
