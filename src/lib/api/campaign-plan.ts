/**
 * The campaign builder's adapter: one plan, saved once, fanned out to each channel at Start (Blueprint CA-1..CA-16).
 *
 * WHAT EXISTS TODAY: per-channel routes only (Meta campaign + ad set + ad, Google create, LinkedIn boost, X create, and their edits).
 * There is NO plan-draft endpoint (CA-1), no fan-out with rollback (CA-3), no profit-guard limit (CA-4), no forecast (CA-6) and no
 * change-the-plan-in-words route (CA-2). This module therefore:
 *   - keeps a draft on this device (`PlanDraftStore`) so the plan can be built, checked and re-opened;
 *   - computes everything that can be computed honestly from the plan and from real reads (budget split, daily spend, pre-flight);
 *   - reports what is missing through `PLAN_API_GAPS`, and `startPlan` answers `not_available` with the missing row. It NEVER answers
 *     success for a campaign nothing created.
 * When the api rows land, only `startPlan` and `PlanDraftStore` change; the pages keep their calls.
 */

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
  status: "draft" | "saved_paused";
  createdAt: string;
  updatedAt: string;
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

// ── The gaps (reported, never faked) ─────────────────────────────────────────────────────

export interface PlanApiGap {
  row: string;
  block: string;
  need: string;
}

/** Every block that has no endpoint yet. The pages render these through the shared "Not available yet" state. */
export const PLAN_API_GAPS: Record<string, PlanApiGap> = {
  draft: { row: "CA-1", block: "Draft the plan", need: "POST a brief, get a plan draft (saved server side, with an id)" },
  words: { row: "CA-2", block: "Change the plan in words", need: "PATCH a plan draft from a sentence" },
  limit: { row: "CA-4", block: "Goal and the most you will pay", need: "the most to pay per order, from the profit guard" },
  forecast: { row: "CA-6", block: "What to expect", need: "an Estimated range of orders and sales from this store's history" },
  start: { row: "CA-3", block: "Start campaign", need: "POST a plan to start: create on every channel, roll back on a failure" },
  started: { row: "CA-3", block: "On each channel", need: "the per-channel result of the start (created, review state, refusal reason)" },
  settings_write: { row: "CA-10..CA-15", block: "Campaign settings", need: "write the settings the channel allows after launch (only name, budget, countries, age and dates are written today)" },
  changes: { row: "CA-15", block: "Changes", need: "a who-changed-what log with 24 hour undo" },
};

export type StartPlanResult = { kind: "not_available"; planId: string; gap: PlanApiGap };

/**
 * Start the plan. No api creates one campaign on every channel yet, so this answers `not_available` with the missing row.
 * ★It must stay that way until CA-3 exists: a "started" answer for a campaign nothing created would be a lie about spend.
 */
export function startPlan(plan: Pick<CampaignPlan, "id">): StartPlanResult {
  return { kind: "not_available", planId: plan.id, gap: PLAN_API_GAPS.start! };
}

// ── The local draft store ───────────────────────────────────────────────────────────────

const STORE_PREFIX = "ph:growth-plan-drafts:";
/** Fired on `window` after a save or remove, so every open screen re-reads (the `storage` event only reaches other tabs). */
export const PLAN_DRAFTS_EVENT = "ph:plan-drafts-changed";

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Plans in a stored text. A malformed entry is dropped rather than thrown; newest first. */
export function parsePlans(raw: string): CampaignPlan[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isPlan).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch {
    return [];
  }
}

/** Drafts on this device, per business. */
export class PlanDraftStore {
  constructor(
    private readonly businessId: string,
    private readonly storage: KeyValueStorage | null = typeof window !== "undefined" ? window.localStorage : null,
  ) {}

  private key(): string {
    return `${STORE_PREFIX}${this.businessId}`;
  }

  /** The stored text, for `useSyncExternalStore`: a stable string until something changes. */
  raw(): string {
    try {
      return this.storage?.getItem(this.key()) ?? "";
    } catch {
      return "";
    }
  }

  list(): CampaignPlan[] {
    return parsePlans(this.raw());
  }

  get(id: string): CampaignPlan | null {
    return this.list().find((p) => p.id === id) ?? null;
  }

  private write(plans: CampaignPlan[]): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(this.key(), JSON.stringify(plans.slice(0, 20)));
    } catch {
      /* storage full or blocked: the plan stays in memory for this visit */
    }
    if (typeof window !== "undefined") window.dispatchEvent(new Event(PLAN_DRAFTS_EVENT));
  }

  save(plan: CampaignPlan): void {
    this.write([{ ...plan, updatedAt: new Date().toISOString() }, ...this.list().filter((p) => p.id !== plan.id)]);
  }

  remove(id: string): void {
    this.write(this.list().filter((p) => p.id !== id));
  }
}

export function isPlan(x: unknown): x is CampaignPlan {
  if (!x || typeof x !== "object") return false;
  const p = x as Partial<CampaignPlan>;
  return typeof p.id === "string" && typeof p.name === "string" && typeof p.startDate === "string" && typeof p.endDate === "string" && typeof p.budget === "number" && !!p.apps && typeof p.apps === "object" && !!p.brief && typeof p.updatedAt === "string";
}

export function newPlanId(now: Date = new Date()): string {
  return `plan-${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
