import { formatDayRange } from "@/lib/home-v2";
import { csvCell } from "@/lib/csv-cell";
import type { AdPlatform, CampaignGoalKey, ChannelsResponse, DecisionView, Figure, HomeResponse, HomeWindowKey, Money, WindowRange } from "@/lib/api/growth-v2";
import type { CampaignPlan, PlanGoalKey } from "@/lib/api/campaign-plan";
import { PLAN_APPS } from "@/lib/api/campaign-plan";
import type { ConsoleWindow } from "@/components/console/window";
import type { TileDelta, TileProps } from "@/components/console/tile";
import { absentReason, figureValue, formatCount, formatDay, formatMoney, formatPercent, unitFor } from "@/lib/growth-v2-figure";

/**
 * Pure helpers behind the Growth pages of the Console redesign (home, campaigns, decisions). No React, so they are unit tested.
 * Every helper keeps "absent" apart from zero: a figure the api could not give is a reason, never a 0 (rule E2).
 */

// -- The window ---------------------------------------------------------------------------

/**
 * The Growth api reads the picker's own windows: 7d, 30d, 90d and Custom (`from` and `to`, both days inside). They all follow the
 * picker, so `follows` is always true; it stays in the shape so callers that state a window of their own keep working (rule A1).
 * The api's windows end yesterday (today is never in one), so "last 7 days" is the 7 whole days before today.
 */
export function growthWindow(w: Pick<ConsoleWindow, "window"> & Partial<Pick<ConsoleWindow, "from" | "to">>): { key: HomeWindowKey; follows: boolean; words: string; range?: WindowRange } {
  if (w.window === "7d") return { key: "7d", follows: true, words: "last 7 days" };
  if (w.window === "30d") return { key: "30d", follows: true, words: "last 30 days" };
  if (w.window === "90d") return { key: "90d", follows: true, words: "last 90 days" };
  if (w.from && w.to) return { key: "custom", follows: true, words: formatDayRange(w.from, w.to) ?? `${w.from} to ${w.to}`, range: { from: w.from, to: w.to } };
  return { key: "30d", follows: true, words: "last 30 days" };
}

// -- Tiles ---------------------------------------------------------------------------------

/** A change fraction (0.18) as a tile delta. Absent, or no `vs` window because compare is off, gives no delta. */
export function fractionDelta(change: Figure | undefined, opts: { higherIsBetter?: boolean; vs?: string } = {}): TileDelta | undefined {
  const f = figureValue(change);
  if (f === undefined || !opts.vs) return undefined;
  const pct = Math.round(Math.abs(f) * 100);
  if (pct === 0) return { value: "no change", tone: "flat", vs: opts.vs };
  const up = opts.higherIsBetter ?? true;
  return { value: `${pct}%`, tone: f > 0 === up ? "good" : "bad", vs: opts.vs };
}

const kpiOf = (home: HomeResponse, key: string) => home.kpis.find((k) => k.key === key);

/**
 * The four Growth tiles: Sales from ads, Ad spend, Return, Cost per order. Counts and costs come straight from the api. "Sales from ads" is
 * the api's `salesFromAds`: the value of the orders our attribution credited to the ads, read from the orders whatever the plan's goal
 * counts. It is never worked out here from a return and the spend; when the api has no figure the tile says why instead of a 0.
 * `compareVs` is the window's compare words ("" when compare is off).
 */
export function homeTiles(home: HomeResponse, compareVs: string, windowWords: string): TileProps[] {
  const currency = moneyCurrency(home.pacing.monthlyCeiling, home.pacing.spentThisMonth);
  const unit = unitFor(home.outcome.kind);
  const outcomes = kpiOf(home, "outcomes");
  const spend = kpiOf(home, "spend");
  const eff = kpiOf(home, home.efficiency.metric);
  const count = figureValue(outcomes?.figure);
  const spendNow = figureValue(spend?.figure);
  const isReturn = home.efficiency.metric === "roas";
  const effNow = figureValue(eff?.figure);

  const credited = home.salesFromAds;
  const sales = figureValue(credited?.value);
  const salesCurrency = credited && "value" in credited.value ? credited.value.currency : currency;
  const creditedOrders = figureValue(credited?.orders);
  const cost = !isReturn ? effNow : count !== undefined && count > 0 && spendNow !== undefined ? spendNow / count : undefined;
  const source = (n: string) => `${n} · ${windowWords}`;

  return [
    sales !== undefined
      ? {
          label: "Sales from ads",
          value: formatMoney(sales, salesCurrency),
          delta: fractionDelta(credited?.change, { vs: compareVs }),
          source: creditedOrders !== undefined ? `${formatCount(creditedOrders)} ${creditedOrders === 1 ? "order" : "orders"} credited to ads · ${windowWords}` : source("orders credited to ads"),
        }
      : { label: "Sales from ads", na: absentReason(credited?.value) ?? "Not available yet", source: windowWords },
    spendNow !== undefined
      ? { label: "Ad spend", value: formatMoney(spendNow, currency), delta: fractionDelta(spend?.change, { vs: compareVs, higherIsBetter: true }), source: source("all connected ad channels") }
      : { label: "Ad spend", na: absentReason(spend?.figure) ?? "Not available yet", source: windowWords },
    isReturn && effNow !== undefined
      ? { label: "Return", value: `${effNow.toFixed(1)}× return`, delta: fractionDelta(eff?.change, { vs: compareVs }), source: "sales from ads ÷ ad spend" }
      : { label: "Return", na: isReturn ? (absentReason(eff?.figure) ?? "Not available yet") : "Not counted: this goal counts orders, so there is no sales value to divide", source: "sales from ads ÷ ad spend" },
    cost !== undefined
      ? {
          label: `Cost per ${unit.one}`,
          value: formatMoney(cost, currency),
          delta: !isReturn ? fractionDelta(eff?.change, { vs: compareVs, higherIsBetter: false }) : undefined,
          source: `ad spend ÷ ${unit.many} from ads`,
        }
      : { label: `Cost per ${unit.one}`, na: absentReason(eff?.figure) ?? "Not available yet", source: `ad spend ÷ ${unit.many} from ads` },
  ];
}

export function moneyCurrency(...monies: Array<Money | undefined>): string {
  for (const m of monies) if (m !== undefined && "currency" in m) return m.currency;
  return "";
}

/** A campaign's daily budget in its OWN currency, or undefined when it has no figure or no known currency: a number is never shown in a currency it is not in (never the plan's). */
export function dailyBudgetText(m: Money | undefined): string | undefined {
  if (m === undefined || !("value" in m) || !m.currency) return undefined;
  return formatMoney(m.value, m.currency);
}

// -- Spend against the ceiling -----------------------------------------------------------------

export interface SpendPace {
  spent: number;
  ceiling: number;
  currency: string;
  /** Whole percent of the ceiling used, capped at 100 for the meter. */
  pctCeiling: number;
  /** Whole percent of the month gone; undefined when the api did not say how long the month is. */
  pctMonth: number | undefined;
  day: number | undefined;
  daysInMonth: number | undefined;
  /** What it is on course for by month end; undefined before day 1 has a figure. */
  projected: number | undefined;
  status: "on_pace" | "ahead" | "behind" | "over";
  word: string;
}

/** The month's spend against its ceiling. Undefined when either money figure is absent (the page then says why). */
export function spendPace(p: HomeResponse["pacing"]): SpendPace | undefined {
  if (!("value" in p.spentThisMonth) || !("value" in p.monthlyCeiling) || p.monthlyCeiling.value <= 0) return undefined;
  const spent = p.spentThisMonth.value;
  const ceiling = p.monthlyCeiling.value;
  const daysInMonth = p.series?.daysInMonth;
  const day = daysInMonth !== undefined ? Math.max(1, daysInMonth - p.daysLeft) : undefined;
  const pctMonth = day !== undefined && daysInMonth ? Math.round((day / daysInMonth) * 100) : undefined;
  const projected = day !== undefined && daysInMonth ? Math.round((spent / day) * daysInMonth) : undefined;
  const pctCeiling = Math.round((spent / ceiling) * 100);
  let status: SpendPace["status"] = "on_pace";
  if (spent >= ceiling) status = "over";
  else if (projected !== undefined && projected > ceiling) status = "ahead";
  else if (projected !== undefined && projected < ceiling * 0.6) status = "behind";
  const word = status === "over" ? "At the ceiling" : status === "ahead" ? "Ahead of pace" : status === "behind" ? "Under pace" : "On pace";
  return { spent, ceiling, currency: p.spentThisMonth.currency, pctCeiling: Math.min(100, pctCeiling), pctMonth, day, daysInMonth, projected, status, word };
}

// -- Channels and campaigns ----------------------------------------------------------------------

/** The apps behind each ad platform the api reports. Meta's one platform covers Instagram and Facebook; the api does not split them. */
export const PLATFORM_APPS: Record<AdPlatform, { logos: string[]; label: string }> = {
  meta: { logos: ["instagram", "facebook"], label: "Instagram and Facebook" },
  google_ads: { logos: ["google_search"], label: "Google" },
  linkedin: { logos: ["linkedin"], label: "LinkedIn" },
  x: { logos: ["x"], label: "X" },
  tiktok: { logos: ["tiktok"], label: "TikTok" },
};

/** The `?channel=` key of the manage panels (`ads-channels.ts`) for each platform. */
export const PLATFORM_PANEL: Record<AdPlatform, "meta" | "google" | "linkedin" | "x" | "tiktok"> = { meta: "meta", google_ads: "google", linkedin: "linkedin", x: "x", tiktok: "tiktok" };

/** The id a campaign's page opens by: Meta and X pages read the platform's own campaign list, so they take the platform id; the others take Peakhour's row id. */
export function campaignPageId(row: Pick<CampaignRow, "platform" | "id" | "platformCampaignId">): string {
  return (row.platform === "meta" || row.platform === "x") && row.platformCampaignId ? row.platformCampaignId : row.id;
}

/** The link to one campaign's page, on its own channel. */
export function campaignPageHref(row: Pick<CampaignRow, "platform" | "id" | "platformCampaignId" | "outside">): string {
  return `/dashboard/growth/campaigns/${encodeURIComponent(campaignPageId(row))}?channel=${PLATFORM_PANEL[row.platform]}${row.outside ? `&account=${encodeURIComponent(row.outside.account)}` : ""}`;
}

/** Who bills the ad spend on each platform, as the merchant knows them: Instagram and Facebook ads are billed by Meta. */
export const PLATFORM_BILLER: Record<AdPlatform, string> = { meta: "Meta", google_ads: "Google", linkedin: "LinkedIn", x: "X", tiktok: "TikTok" };

/** "Meta", "Google and LinkedIn": who bills the ad spend of the platforms these operations touch (each once, in the order met). */
export function billedBy(ops: ReadonlyArray<{ platform: AdPlatform }>): string {
  const names = [...new Set(ops.map((o) => PLATFORM_BILLER[o.platform]))];
  return names.length <= 1 ? (names[0] ?? "the ad platform") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export type CampaignFilter = "all" | "running" | AdPlatform;

/** The status groups "More filters" offers: a campaign is in exactly one. */
export type StatusGroup = "running" | "paused" | "ended" | "draft" | "problem" | "other";
export const STATUS_GROUPS: ReadonlyArray<{ key: StatusGroup; label: string }> = [
  { key: "running", label: "Running" },
  { key: "paused", label: "Paused" },
  { key: "ended", label: "Ended" },
  { key: "draft", label: "Draft or in review" },
  { key: "problem", label: "Has a problem" },
  { key: "other", label: "Other" },
];

/** The words of a status, whole ("with_issues" is "with" and "issues"; "suspended" is never "ended"). */
const wordsOf = (status: string): string[] => status.toLowerCase().split(/[^a-z]+/).filter(Boolean);
const PROBLEM = /^(suspend|disabl|reject|fail|disapprov|issue|problem|error|unavailabl|billing)/;
/** The words of a campaign that is over: ended, removed, cancelled, stopped, deleted (or on its way to it). */
const ENDED = /^(ended|expired|complete|completed|archived|finished|removed|cancel+ed|stopped|deleted|deletion)$/;
/** The words of a campaign the platform is serving or could serve. A status with none of these is `other`, never Running. */
const RUNNING = /^(active|running|enabl|live|serving|delivering|learning|limited|reduc|over|process|preapproved)/;

/**
 * The ONE place a status word becomes a group. A problem is checked before an end (so "suspended" and "disabled" are not "ended"), whole words are read (so "unpaused" is not
 * "paused"), every review status is draft or in review, and what is left runs. The tone, the Running chip and More filters all read this, so they cannot disagree.
 */
export function statusGroup(status: string): StatusGroup {
  const w = wordsOf(status);
  // ★A NEGATION COMES FIRST: "not delivering", "no delivery", "inactive" are not Running whatever running word follows.
  if (w.some((x) => x === "not" || x === "no" || x === "inactive" || x === "non") && !w.some((x) => PROBLEM.test(x) || ENDED.test(x) || x === "paused" || x === "pause")) return "other";
  if (w.some((x) => PROBLEM.test(x))) return "problem";
  if (w.some((x) => x === "paused" || x === "pause")) return "paused";
  if (w.some((x) => ENDED.test(x))) return "ended";
  if (w.some((x) => x === "draft" || x.startsWith("review") || x === "waiting" || x === "pending")) return "draft";
  return w.some((x) => RUNNING.test(x)) ? "running" : "other";
}

/** What a status word says, as a pill tone and the word itself (colour is never the only signal). */
export function statusTone(status: string): "ok" | "high" | "med" | "crit" {
  const g = statusGroup(status);
  if (g === "problem") return "crit";
  if (g === "paused" || g === "ended" || g === "other") return "med";
  const w = wordsOf(status);
  if (g === "draft") return w.includes("draft") ? "med" : "high";
  return w.some((x) => /^(reduc|learning|limited|over)/.test(x)) ? "high" : "ok";
}

export const isRunning = (status: string) => statusGroup(status) === "running";

/** A campaign row. `outside`: an X campaign made outside Peakhour (in X Ads Manager), listed read-only with the ad account it is in; its page opens in that account. */
export type CampaignRow = ChannelsResponse["campaigns"][number] & {
  outside?: { account: string; accountName: string };
  /** A drafted plan waiting for Start: it has no campaign on any channel yet, so it spends nothing and has no results. `href` opens the plan; `channels` are the apps it would run on. */
  waiting?: { href: string; channels: AdPlatform[] };
};

/** The extra filters behind "More filters"; empty means no limit. */
export interface MoreFilters {
  status?: StatusGroup;
  goal?: CampaignGoalKey;
}

/** The channel words of a row: a draft's chosen channels ("No channel chosen" when it has none yet), otherwise the one platform's label. One place for the table, search and the CSV. */
export function channelWords(c: Pick<CampaignRow, "platform" | "waiting">): string {
  if (c.waiting) return c.waiting.channels.length > 0 ? c.waiting.channels.map((p) => PLATFORM_APPS[p].label).join(", ") : "No channel chosen";
  return PLATFORM_APPS[c.platform].label;
}

/** The campaigns the chip, search and "More filters" leave in. `query` is matched against the name and the platform's words. */
export function filterCampaigns(rows: readonly CampaignRow[], filter: CampaignFilter, query: string, more: MoreFilters = {}): CampaignRow[] {
  const q = query.trim().toLowerCase();
  return rows.filter((c) => {
    if (filter === "running" && !isRunning(c.status)) return false;
    if (filter !== "all" && filter !== "running" && !(c.waiting ? c.waiting.channels.includes(filter) : c.platform === filter)) return false;
    if (more.status && statusGroup(c.status) !== more.status) return false;
    if (more.goal && c.goal?.key !== more.goal) return false;
    return q === "" || c.name.toLowerCase().includes(q) || channelWords(c).toLowerCase().includes(q);
  });
}

/** The goals the listed campaigns have, once each in the order met: what the Goal filter offers. */
export function goalsIn(rows: readonly CampaignRow[]): Array<{ key: CampaignGoalKey; label: string }> {
  const seen = new Map<CampaignGoalKey, string>();
  for (const c of rows) if (c.goal && !seen.has(c.goal.key)) seen.set(c.goal.key, c.goal.label);
  return [...seen].map(([key, label]) => ({ key, label }));
}

/** The status as a word: "Ended 30 Nov" for a finished campaign that recorded its end, the status as stored otherwise. */
export function statusWord(c: Pick<CampaignRow, "status" | "endsOn" | "waiting">): string {
  if (c.waiting) return "Waiting on you";
  // "active" is "Running" and "completed" is "Ended": the words the table draws.
  const word = c.status.toLowerCase() === "active" ? "Running" : statusGroup(c.status) === "ended" ? "Ended" : c.status.charAt(0).toUpperCase() + c.status.slice(1);
  return c.endsOn && statusGroup(c.status) === "ended" ? `Ended ${formatDay(c.endsOn)}` : word;
}

/** "3–30 Nov", "28 Oct – 3 Nov", or one date for a one-day window: the days the figures cover (`to` exclusive, as the api sends it). "" when either end is not a date. */
export function windowRangeWords(from: string, to: string): string {
  const end = Date.parse(`${to.slice(0, 10)}T00:00:00.000Z`);
  if (Number.isNaN(end) || Number.isNaN(Date.parse(`${from.slice(0, 10)}T00:00:00.000Z`))) return "";
  const last = new Date(end - 86_400_000).toISOString().slice(0, 10);
  const a = formatDay(from), b = formatDay(last);
  if (!a || !b) return "";
  if (from.slice(0, 10) === last) return a;
  // ★A window across two years names both years; the days collapse to "3–30 Nov" only inside one month of one year.
  const ya = from.slice(0, 4), yb = last.slice(0, 4);
  if (ya !== yb) return `${a} ${ya} – ${b} ${yb}`;
  const [da, ma] = a.split(" "), [, mb] = b.split(" ");
  return ma === mb ? `${da}–${b}` : `${a} – ${b}`;
}

/** A cell of the table: the text, and why when it is a dash. */
export interface Cell {
  text: string;
  /** The reason a figure is not there, for the cell's tooltip; absent when the cell has its figure. */
  why?: string;
}

const REASONS: Record<string, string> = {
  channel_runs_several_campaigns: "Orders are credited to the channel, not to one campaign, and this channel runs several.",
  credit_is_per_channel: "Orders are credited to the channel, not to one campaign.",
  goal_is_leads: "This campaign is for leads, so it has no sales or orders.",
  leads_not_measured: "This channel does not report leads for this campaign.",
  leads_unreadable: "The leads could not be read just now.",
  nothing_to_divide_by: "Nothing yet to work it out from.",
  // One sentence per goal: a campaign for something other than orders has no sales, orders or return, and says what it is for.
  goal_is_visits: "This campaign is for visits to your site, so it has no sales or orders.",
  goal_is_awareness: "This campaign is for people getting to know you, so it has no sales or orders.",
  goal_is_engagement: "This campaign is for engagement, so it has no sales or orders.",
  goal_is_installs: "This campaign is for app installs, so it has no sales or orders.",
  not_managed: "Peakhour does not run this campaign, so there is no daily budget to show or change here.",
  unreadable: "The daily budget could not be read just now.",
};
/** Reasons that end in the window ("no_leads_held_this_week"): one sentence each, read by prefix. */
const REASON_PREFIXES: ReadonlyArray<readonly [string, string]> = [["no_leads_held_this_", "No leads from this campaign were recorded in this window."]];
const whyOf = (f: Parameters<typeof absentReason>[0]): string => {
  const r = f !== undefined && "absent" in f ? f.absent : undefined;
  const byPrefix = r !== undefined ? REASON_PREFIXES.find(([p]) => r.startsWith(p))?.[1] : undefined;
  return (r !== undefined ? REASONS[r] : undefined) ?? byPrefix ?? absentReason(f) ?? "Not available yet";
};
const dash = (f: Parameters<typeof absentReason>[0]): Cell => ({ text: "–", why: whyOf(f) });

/**
 * The five result cells of a campaign row, one unit per column: sales in money, orders as a count, return as a multiple, cost per result per order or per lead.
 * A lead campaign shows leads and cost per lead and says "leads, not sales"; it never shows a made-up return or a 0 in sales.
 */
export function campaignCells(c: CampaignRow, planCurrency: string, plan?: PlanResult): { sales: Cell; orders: Cell; ret: Cell; cost: Cell } {
  // A cost is in the currency the campaign's own spend is in, then the plan's.
  const money = (m: Money | Figure | undefined) => formatMoney(figureValue(m)!, moneyCurrency(m as Money | undefined) || moneyCurrency(c.spend) || planCurrency);
  if (c.waiting) return { sales: { text: "not started" }, orders: { text: "–", why: "Not started yet: nothing has run." }, ret: { text: "–", why: "Not started yet: nothing has run." }, cost: { text: "–", why: "Not started yet: nothing has run." } };
  if (c.goal?.key === "leads") {
    const leads = figureValue(c.leads);
    return {
      sales: { text: "leads, not sales" },
      orders: leads === undefined ? dash(c.leads) : { text: `${formatCount(leads)} ${leads === 1 ? "lead" : "leads"}` },
      ret: { text: "n/a" },
      cost: figureValue(c.costPerLead) === undefined ? dash(c.costPerLead) : { text: `${money(c.costPerLead)} / lead` },
    };
  }
  const orders = figureValue(c.orders);
  const roas = figureValue(c.roas);
  // ★The plan counts something other than orders (bookings, calls, installs...): the result columns are THAT, from the campaign's own outcomes and efficiency, never orders.
  if (plan && plan.kind !== "sales") {
    const outcomes = figureValue(c.outcomes);
    return {
      sales: figureValue(c.sales) === undefined ? dash(c.sales) : { text: money(c.sales) },
      orders: outcomes === undefined ? dash(c.outcomes) : { text: formatCount(outcomes) },
      ret: roas === undefined ? dash(c.roas) : { text: `${roas.toFixed(1)}×` },
      // ★A plan judged on RETURN has no cost per result: that cell is a dash with its reason, never a multiple under a cost heading.
      cost: plan.metric === "roas" ? { text: "–", why: "This plan is judged on return, so there is no cost per result." } : figureValue(c.efficiency) === undefined ? dash(c.efficiency) : { text: efficiencyText(plan.metric, c.efficiency, moneyCurrency(c.spend) || planCurrency, unitFor(plan.kind).one) },
    };
  }
  return {
    sales: figureValue(c.sales) === undefined ? dash(c.sales) : { text: money(c.sales) },
    orders: orders === undefined ? dash(c.orders) : { text: formatCount(orders) },
    ret: roas === undefined ? dash(c.roas) : { text: `${roas.toFixed(1)}×` },
    cost: figureValue(c.costPerOrder) === undefined ? dash(c.costPerOrder) : { text: `${money(c.costPerOrder)} / order` },
  };
}

/** What the plan counts and how it judges it: the result columns follow this. Absent with no plan (every result is then absent anyway). */
export interface PlanResult { kind: ChannelsResponse["outcome"]["kind"]; metric: ChannelsResponse["efficiency"]["metric"] }
export function planResultOf(c: Pick<ChannelsResponse, "mandate" | "outcome" | "efficiency">): PlanResult | undefined {
  return c.mandate === "none" || !c.outcome ? undefined : { kind: c.outcome.kind, metric: c.efficiency?.metric ?? "cost_per_outcome" };
}
/** The header of the count column: Orders for a sales plan, otherwise what the plan counts (Bookings, Calls, Installs...). */
export function resultHeader(c: Pick<ChannelsResponse, "mandate" | "outcome" | "efficiency">): string {
  const plan = planResultOf(c);
  if (!plan || plan.kind === "sales") return "Orders";
  const many = unitFor(plan.kind).many;
  return `${many.charAt(0).toUpperCase()}${many.slice(1)}`;
}

/** The Total row: the whole business over the window, from the same figures Home reads (never the sum of the rows, which credit does not split). */
export function totalCells(c: ChannelsResponse, planCurrency: string): { spend: Cell; sales: Cell; orders: Cell; ret: Cell; cost: Cell } {
  const t = c.totals;
  const plan = planResultOf(c);
  if (plan && plan.kind !== "sales") {
    const outcomes = figureValue(t.outcomes);
    const m = (x: Money | Figure | undefined) => formatMoney(figureValue(x)!, moneyCurrency(x as Money | undefined) || planCurrency);
    const roas = figureValue(t.roas);
    return {
      spend: figureValue(t.spend) === undefined ? dash(t.spend) : { text: m(t.spend) },
      sales: figureValue(t.sales) === undefined ? dash(t.sales) : { text: m(t.sales) },
      orders: outcomes === undefined ? dash(t.outcomes) : { text: formatCount(outcomes) },
      ret: roas === undefined ? dash(t.roas) : { text: `${roas.toFixed(1)}×` },
      cost: figureValue(t.efficiency) === undefined ? dash(t.efficiency) : { text: efficiencyText(plan.metric, t.efficiency, moneyCurrency(t.spend) || planCurrency, unitFor(plan.kind).one) },
    };
  }
  const money = (m: Money | Figure | undefined) => formatMoney(figureValue(m)!, moneyCurrency(m as Money | undefined) || planCurrency);
  const roas = figureValue(t.roas);
  return {
    spend: figureValue(t.spend) === undefined ? dash(t.spend) : { text: money(t.spend) },
    sales: figureValue(t.sales) === undefined ? dash(t.sales) : { text: money(t.sales) },
    orders: figureValue(t.orders) === undefined ? dash(t.orders) : { text: formatCount(figureValue(t.orders)!) },
    ret: roas === undefined ? dash(t.roas) : { text: `${roas.toFixed(1)}×` },
    cost: figureValue(t.costPerOrder) === undefined ? dash(t.costPerOrder) : { text: `${money(t.costPerOrder)} / order` },
  };
}

/**
 * Cost per result in words: money per order for a cost goal, a multiple for a return. An absent figure is its reason, never 0.
 */
export function efficiencyText(metric: ChannelsResponse["efficiency"]["metric"], f: Figure, currency: string, unitOne: string): string {
  const v = figureValue(f);
  if (v === undefined) return "–";
  return metric === "roas" ? `${v.toFixed(1)}×` : `${formatMoney(v, currency)} / ${unitOne}`;
}

/** Ad spend per platform for the "Ad spend by channel" card: the share of the total, only from platforms with a spend figure. */
export function spendByPlatform(c: ChannelsResponse): Array<{ platform: AdPlatform; spend: number; share: number; efficiency: Figure; currency: string; /** Sales over spend for the channel, when the api has both. */ roas?: number }> {
  const rows = c.health.filter((h) => "value" in h.spend && h.spend.value > 0).map((h) => ({ platform: h.platform, spend: (h.spend as { value: number }).value, efficiency: h.efficiency, currency: (h.spend as { currency: string }).currency, ...(figureValue(h.roas) !== undefined ? { roas: figureValue(h.roas)! } : {}) }));
  // A share is within one currency: without a plan each channel is in its own campaigns' currency, and two currencies are never added.
  const totalOf = (currency: string) => rows.filter((r) => r.currency === currency).reduce((s, r) => s + r.spend, 0);
  return rows.map((r) => ({ ...r, share: totalOf(r.currency) > 0 ? r.spend / totalOf(r.currency) : 0 })).sort((a, b) => b.spend - a.spend);
}

/** "3% of the ceiling used" style percent text. */
export const pctWords = (fraction: number) => formatPercent(fraction);

// -- Spend decisions --------------------------------------------------------------------------------

/**
 * What approving a decision commits in ad spend, for the "Yes, spend X" confirm: a new campaign's daily budget, or the rise of a daily
 * budget. A move that only shifts budget between campaigns commits nothing extra. Undefined when the decision's ops carry no money.
 * `perDay` says the amount is a daily figure.
 */
export function spendCommitment(d: Pick<DecisionView, "ops">, fallbackCurrency: string): { amount: number; currency: string; perDay: boolean } | undefined {
  let total = 0;
  let currency = fallbackCurrency;
  let found = false;
  for (const op of d.ops) {
    if (op.op === "create_campaign") {
      const spec = (op.to ?? {}) as { dailyBudget?: unknown; currency?: unknown };
      if (typeof spec.dailyBudget === "number" && spec.dailyBudget > 0) {
        total += spec.dailyBudget;
        found = true;
        if (typeof spec.currency === "string") currency = spec.currency;
      }
    } else if (op.op === "set_daily_budget" && typeof op.to === "number" && typeof op.from === "number" && op.to > op.from) {
      total += op.to - op.from;
      found = true;
    }
  }
  return found && total > 0 ? { amount: total, currency, perDay: true } : undefined;
}

/** "Yes, spend ₹500 a day", or the plain verb when nothing extra is spent. */
export function spendConfirmLabel(c: ReturnType<typeof spendCommitment>): string {
  return c ? `Yes, spend ${formatMoney(c.amount, c.currency)}${c.perDay ? " a day" : ""}` : "Yes, apply it";
}

// -- CSV ---------------------------------------------------------------------------------------------

/**
 * The visible campaigns as CSV text (what "Download CSV" saves): the table's columns, each in its own unit, following the same outcome branch as `campaignCells` (a plan that counts bookings,
 * calls or installs saves THOSE and their cost, never orders). An absent figure is empty, never 0. The daily budget column is empty for a campaign that is not managed here.
 */
export function campaignsCsv(rows: readonly CampaignRow[], planCurrency = "", plan?: PlanResult): string {
  const other = plan && plan.kind !== "sales" ? plan : undefined;
  const countHeader = other ? (() => { const many = unitFor(other.kind).many; return `${many.charAt(0).toUpperCase()}${many.slice(1)}`; })() : "Orders";
  const head = ["Campaign", "Channel", "Goal", "Status", "Currency", "Ad spend", "Daily budget", "Sales", countHeader, "Leads", "Return", "Cost per result", "Cost per result unit"];
  const num = (f: Money | Figure | undefined) => {
    const v = figureValue(f);
    return v === undefined ? null : v;
  };
  const body = rows.map((c) => {
    const lead = c.goal?.key === "leads";
    const count = other ? c.outcomes : c.orders;
    const cost = lead ? c.costPerLead : other ? c.efficiency : c.costPerOrder;
    return [
      c.name,
      channelWords(c),
      c.goal?.label ?? "",
      statusWord(c),
      moneyCurrency(c.spend) || planCurrency,
      num(c.spend),
      c.managed === false || c.waiting ? null : num(c.dailyBudget),
      lead ? null : num(c.sales),
      lead ? null : num(count),
      lead ? num(c.leads) : null,
      lead ? null : num(c.roas),
      other?.metric === "roas" && !lead ? null : num(cost),
      lead ? "lead" : other?.metric === "roas" ? "" : other ? unitFor(other.kind).one : "order",
    ];
  });
  // ★Figures go in as numbers: csvCell guards text only, so a negative figure stays one.
  return [head, ...body].map((r) => r.map(csvCell).join(",")).join("\n");
}

// -- What's working ----------------------------------------------------------------------------------------

/** The apps that report orders after only a view, by the name a merchant knows, keyed by the AD platform their ads run through (Instagram and Facebook ads are one Meta account). */
const VIEW_REPORTING: ReadonlyArray<readonly [platform: string, names: readonly string[]]> = [["meta", ["Instagram", "Facebook"]], ["linkedin", ["LinkedIn"]]];

/**
 * The words under "Orders after seeing an ad: Not counted". It names the apps whose ADS this business has connected or runs (`adPlatforms`: the ad platforms that are not "not connected"),
 * never the organic pages it posts to. With none known (the read is loading or failed, or none of them runs ads) it says the general thing and names nobody.
 */
export function viewOnlySource(adPlatforms?: ReadonlySet<string>): string {
  const names = VIEW_REPORTING.filter(([platform]) => adPlatforms?.has(platform)).flatMap(([, n]) => n);
  if (names.length === 0) return "Some channels also report orders after only a view; we count clicks only";
  const list = names.length === 1 ? names[0]! : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `${list} also ${names.length === 1 ? "reports" : "report"} orders after only a view; we count clicks only`;
}

/** The five tiles of What's working: Sales, Orders, Return, Cost per order, and the view-only orders we do not count (never a 0). */
export function workingTiles(home: HomeResponse, compareVs: string, windowWords: string, adPlatforms?: ReadonlySet<string>): TileProps[] {
  const [sales, , ret, cost] = homeTiles(home, compareVs, windowWords);
  const unit = unitFor(home.outcome.kind);
  const outcomes = kpiOf(home, "outcomes");
  const count = figureValue(outcomes?.figure);
  const orders: TileProps =
    count !== undefined
      ? { label: `${unit.many.charAt(0).toUpperCase()}${unit.many.slice(1)} from ads`, value: formatCount(count), delta: fractionDelta(outcomes?.change, { vs: compareVs }), source: `paid clicks only · ${windowWords}` }
      : { label: `${unit.many.charAt(0).toUpperCase()}${unit.many.slice(1)} from ads`, na: absentReason(outcomes?.figure) ?? "Not available yet", source: windowWords };
  const viewOnly: TileProps = {
    label: `${unit.many.charAt(0).toUpperCase()}${unit.many.slice(1)} after seeing an ad`,
    na: "Not counted",
    source: viewOnlySource(adPlatforms),
  };
  return [sales, orders, ret, cost, viewOnly];
}

/** Dates (UTC day) of the eight weekly buckets of a Home KPI spark, oldest first. The buckets are 7 days each and end where the window ends (`to` is exclusive). */
export function sparkWeekStarts(windowTo: string, buckets: number): string[] {
  const end = Date.parse(`${windowTo.slice(0, 10)}T00:00:00.000Z`);
  if (Number.isNaN(end)) return [];
  return Array.from({ length: buckets }, (_, i) => new Date(end - (buckets - i) * 7 * 86_400_000).toISOString().slice(0, 10));
}

/**
 * The weekly outcomes as chart points; weeks the api could not read are left out, never drawn as zero. With `priorSpark` (asked with `series=prior`),
 * each point also carries the same week one window length earlier as `prior`, by position; a prior week the api could not read has no `prior`.
 */
export function weeklyOutcomePoints(home: HomeResponse): Array<{ date: string; value: number; prior?: number }> {
  const kpi = kpiOf(home, "outcomes");
  const spark = kpi?.spark ?? [];
  const prior = kpi?.priorSpark;
  const dates = sparkWeekStarts(home.window.to, spark.length);
  return spark.flatMap((f, i) => {
    const v = figureValue(f);
    if (v === undefined || !dates[i]) return [];
    const p = prior ? figureValue(prior[i]) : undefined;
    return [{ date: dates[i], value: v, ...(p !== undefined ? { prior: p } : {}) }];
  });
}

/** Up to three plain sentences about what changed, each only from a figure that is present. */
export function whatChangedLines(home: HomeResponse, openDecisions: number | undefined, windowWords: string): string[] {
  const out: string[] = [];
  const currency = moneyCurrency(home.pacing.monthlyCeiling, home.pacing.spentThisMonth);
  const unit = unitFor(home.outcome.kind);
  const outcomes = kpiOf(home, "outcomes");
  const eff = kpiOf(home, home.efficiency.metric);
  const oc = figureValue(outcomes?.change);
  if (oc !== undefined && Math.round(Math.abs(oc) * 100) > 0) out.push(`${unit.many.charAt(0).toUpperCase()}${unit.many.slice(1)} from ads are ${Math.round(Math.abs(oc) * 100)}% ${oc > 0 ? "up" : "down"} on the period before (${windowWords}).`);
  const ec = figureValue(eff?.change);
  const now = figureValue(eff?.figure);
  if (ec !== undefined && now !== undefined && Math.round(Math.abs(ec) * 100) > 0) {
    const nowText = home.efficiency.metric === "roas" ? `${now.toFixed(1)}×` : formatMoney(now, currency);
    out.push(home.efficiency.metric === "roas" ? `Return is ${Math.round(Math.abs(ec) * 100)}% ${ec > 0 ? "higher" : "lower"}, at ${nowText}.` : `Cost per ${unit.one} is ${Math.round(Math.abs(ec) * 100)}% ${ec < 0 ? "lower" : "higher"}, at ${nowText}.`);
  }
  if (openDecisions !== undefined && openDecisions > 0) out.push(`${openDecisions} ${openDecisions === 1 ? "decision is" : "decisions are"} waiting on you.`);
  return out;
}

// -- Plans waiting for Start ---------------------------------------------------------------------------

/** The goal words the api uses for a campaign's objective (api `goalOfObjective`), so a plan's row and a campaign's row say the same thing. */
export const GOAL_WORDS: Record<CampaignGoalKey, string> = { orders: "More orders", leads: "More leads", visits: "More visits to my site", awareness: "More people know us", engagement: "More engagement", installs: "More app installs" };
const PLAN_GOAL_KEY: Record<PlanGoalKey, CampaignGoalKey> = { orders: "orders", win_back: "orders", leads: "leads", visits: "visits", awareness: "awareness", boost_post: "engagement" };
const SETTINGS_PLATFORM: Record<string, AdPlatform> = { meta: "meta", google: "google_ads", linkedin: "linkedin", x: "x", tiktok: "tiktok" };

/**
 * A drafted plan (or one saved paused) that nobody has started is a row: "Waiting on you", no spend, nothing started. It is read from the plans engine's own list (the one read
 * the started plans use), never made up from campaigns; a plan that was started has its campaigns, which are the rows. Its channels are the apps it would run on.
 */
export function planDraftRows(plans: readonly CampaignPlan[], currency: string): CampaignRow[] {
  return plans
    .filter((p) => p.status === "draft" || p.status === "saved_paused")
    .map((p) => {
      // An app key this build does not know is skipped, and a plan with no brief reads as an orders plan: a draft row must never break the page.
      const channels = [...new Set(Object.entries(p.apps ?? {}).filter(([, a]) => a?.on).map(([k]) => PLAN_APPS.find((d) => d.key === k)?.channel).map((ch) => (ch ? SETTINGS_PLATFORM[ch] : undefined)).filter((x): x is AdPlatform => x !== undefined))];
      const key = (p.brief?.goal ? PLAN_GOAL_KEY[p.brief.goal] : undefined) ?? "orders";
      return {
        id: `plan:${p.id}`,
        platform: channels[0] ?? "meta",
        name: p.name,
        status: "waiting on you",
        dailyBudget: { absent: "not_started" },
        spend: { value: 0, currency },
        outcomes: { absent: "not_started" },
        efficiency: { absent: "not_started" },
        sales: { absent: "not_started" },
        goal: { key, label: GOAL_WORDS[key] },
        waiting: { href: `/dashboard/growth/campaigns/new/plan?draft=${encodeURIComponent(p.id)}`, channels },
      } satisfies CampaignRow;
    });
}
