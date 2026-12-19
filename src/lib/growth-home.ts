import type { TileProps } from "@/components/console/tile";
import type { NeedsYouRow } from "@/components/console/needs-you-list";
import type { BusinessType, DoNextItem, FeedRanMode, GoalRules, HomeLimits, HomeResponse, HomeRulesResponse, Money, OutcomeKind, RuleFigure, WantMore } from "@/lib/api/growth-v2";
import type { TrackingSummary } from "@/lib/api/growth";
import { absentReason, figureValue, formatCount, formatMoney, unitFor } from "@/lib/growth-v2-figure";
import { fractionDelta, homeTiles, moneyCurrency } from "@/lib/growth-console";
import { CAMPAIGNS_ROUTE, DECISIONS_ROUTE, FIRST_RUN_ROUTE, GOALS_ROUTE } from "@/lib/growth-v2-nav";

/**
 * Pure model behind the Growth home redesign (GH-home). No React, so every state and every goal kind is table tested.
 *
 * ★NOTHING HERE IS HARD-CODED TO ONE BUSINESS. The goal kind, the currency, the business type, the ceiling and the rules all come from the api
 * (`GET /home`, `GET /home/rules`); the only constants are copy. A figure the api cannot give is a reason, never 0 (rule E2).
 */

/** Where the customer list lives (the Refresh now button and its last result). */
export const AUDIENCES_ROUTE = `${CAMPAIGNS_ROUTE}/audiences`;
export { TRACKING_ROUTE } from "@/lib/growth-setup";
import { TRACKING_ROUTE } from "@/lib/growth-setup";

const cap = (s: string) => `${s.charAt(0).toUpperCase()}${s.slice(1)}`;
const kpiOf = (home: HomeResponse, key: string) => home.kpis.find((k) => k.key === key);

// -- Tiles by goal kind -------------------------------------------------------------------------

/** Why a count of people reached is not shown: the ad channels report it, but Peakhour does not store it. */
export const REACH_NOT_REPORTED = "Not reported: your ad channels do not give Peakhour a count of people reached.";

/**
 * The four tiles for the plan's headline goal, by its kind.
 *   orders (sales): sales from ads, spend, return, cost per order (the existing `homeTiles`).
 *   leads: leads, spend, cost per lead, leads accepted.
 *   awareness: reached, spend, cost per 1,000 reached, seen 3+ times (reach is not stored, so these say "not reported").
 *   traffic: visits, spend, cost per visit, stayed and read.
 *   any other kind (bookings, calls, store visits, installs): its count, spend, cost per one, and the same count's change.
 * A tile with no figure shows its reason, never a 0.
 */
export function goalTiles(home: HomeResponse, compareVs: string, windowWords: string): TileProps[] {
  const kind: OutcomeKind = home.outcome.kind;
  if (kind === "sales") return homeTiles(home, compareVs, windowWords);
  const currency = moneyCurrency(home.pacing.monthlyCeiling, home.pacing.spentThisMonth);
  const unit = unitFor(kind);
  const outcomes = kpiOf(home, "outcomes");
  const spend = kpiOf(home, "spend");
  const eff = kpiOf(home, home.efficiency.metric);
  const count = figureValue(outcomes?.figure);
  const spendNow = figureValue(spend?.figure);
  const effNow = figureValue(eff?.figure);
  const src = (n: string) => `${n} · ${windowWords}`;

  const spendTile: TileProps =
    spendNow !== undefined
      ? { label: "Ad spend", value: formatMoney(spendNow, currency), delta: fractionDelta(spend?.change, { vs: compareVs, higherIsBetter: true }), source: src("all connected ad channels") }
      : { label: "Ad spend", na: absentReason(spend?.figure) ?? "Not available yet", source: windowWords };

  if (kind === "awareness") {
    const per1000 = home.efficiency.metric === "cost_per_outcome" ? effNow : undefined;
    return [
      count !== undefined
        ? { label: "People reached", value: formatCount(count), delta: fractionDelta(outcomes?.change, { vs: compareVs }), source: src("reported by the ad channels") }
        : { label: "People reached", na: REACH_NOT_REPORTED, source: windowWords },
      spendTile,
      per1000 !== undefined
        ? { label: "Cost per 1,000 reached", value: formatMoney(per1000, currency), delta: fractionDelta(eff?.change, { vs: compareVs, higherIsBetter: false }), source: "ad spend ÷ people reached × 1,000" }
        : { label: "Cost per 1,000 reached", na: REACH_NOT_REPORTED, source: "ad spend ÷ people reached × 1,000" },
      notReportedTile(home, "seen_3_plus", "Seen 3+ times", REACH_NOT_REPORTED, windowWords),
    ];
  }

  if (kind === "traffic") {
    return [
      count !== undefined
        ? { label: "Visits", value: formatCount(count), delta: fractionDelta(outcomes?.change, { vs: compareVs }), source: src("visits from ads") }
        : { label: "Visits", na: absentReason(outcomes?.figure) ?? "Not available yet", source: windowWords },
      spendTile,
      effNow !== undefined && home.efficiency.metric === "cost_per_outcome"
        ? { label: "Cost per visit", value: formatMoney(effNow, currency), delta: fractionDelta(eff?.change, { vs: compareVs, higherIsBetter: false }), source: "ad spend ÷ visits from ads" }
        : { label: "Cost per visit", na: absentReason(eff?.figure) ?? "Not available yet", source: "ad spend ÷ visits from ads" },
      notReportedTile(home, "stayed_read", "Stayed and read", "Not reported yet: Peakhour has no count of visits that stayed and read for this window.", windowWords),
    ];
  }

  const label = cap(unit.many);
  const cost = home.efficiency.metric === "cost_per_outcome" ? effNow : count !== undefined && count > 0 && spendNow !== undefined ? spendNow / count : undefined;
  const tiles: TileProps[] = [
    count !== undefined
      ? { label, value: formatCount(count), delta: fractionDelta(outcomes?.change, { vs: compareVs }), source: src("from your ads") }
      : { label, na: absentReason(outcomes?.figure) ?? "Not available yet", source: windowWords },
    spendTile,
    cost !== undefined
      ? { label: `Cost per ${unit.one}`, value: formatMoney(cost, currency), delta: home.efficiency.metric === "cost_per_outcome" ? fractionDelta(eff?.change, { vs: compareVs, higherIsBetter: false }) : undefined, source: `ad spend ÷ ${unit.many} from ads` }
      : { label: `Cost per ${unit.one}`, na: absentReason(eff?.figure) ?? "Not available yet", source: `ad spend ÷ ${unit.many} from ads` },
  ];
  if (kind === "leads") {
    tiles.push(notReportedTile(home, "leads_accepted", "Leads accepted", "Not reported yet: Peakhour does not know which leads you accepted.", windowWords));
  }
  return tiles;
}

/** A tile read from a KPI the api may or may not send; without it, the stated reason (never 0). */
function notReportedTile(home: HomeResponse, key: string, label: string, reason: string, windowWords: string): TileProps {
  const k = kpiOf(home, key);
  const v = figureValue(k?.figure);
  if (v !== undefined) return { label, value: formatCount(v), source: `${windowWords}` };
  return { label, na: absentReason(k?.figure) ?? reason, source: windowWords };
}

/** The goal strip: one chip per active or scheduled goal, with its kind in the merchant's words and what it has done this month. */
export interface GoalChip {
  id: string;
  label: string;
  kindWord: string;
  status: "active" | "scheduled";
  primary: boolean;
  /** "12 orders this month", or the reason when the count is absent. */
  progress: string;
}

export function goalChips(home: HomeResponse): GoalChip[] {
  return home.goals.items.map((g) => {
    const u = unitFor(g.kind);
    const n = figureValue(g.soFar);
    return {
      id: g.goalId,
      label: g.label,
      kindWord: u.many,
      status: g.status,
      primary: g.primary,
      progress: g.status === "scheduled" ? "not started" : n !== undefined ? `${formatCount(n)} ${n === 1 ? u.one : u.many} this month` : g.kind === "awareness" ? "reach not reported" : (absentReason(g.soFar) ?? "not available yet"),
    };
  });
}

// -- Do next -------------------------------------------------------------------------------------

const DO_NEXT_VERB: Record<DoNextItem["kind"], string> = { approval: "Review", deadline: "Look at stock", fix: "Fix", idea: "See the plan" };

/** Where a Do next item's one action goes. */
export function doNextHref(item: DoNextItem): string {
  switch (item.target.type) {
    case "decision":
      return item.target.id ? `${DECISIONS_ROUTE}?item=${encodeURIComponent(item.target.id)}` : DECISIONS_ROUTE;
    case "stock":
      return "/dashboard/commerce/stock";
    case "tracking":
      return TRACKING_ROUTE;
    case "plan":
      return GOALS_ROUTE;
  }
}

/** "About 12,000 at stake, by 3 Jan": the money behind the item and when it lapses, only from what the api sent. */
export function doNextMeta(item: DoNextItem, timeZone?: string | null): string {
  const parts = [item.why];
  if (item.valueAtStake) parts.push(`About ${formatMoney(item.valueAtStake.amount, item.valueAtStake.currency)} at stake (${item.valueAtStake.basis}).`);
  const by = deadlineWords(item.deadline, timeZone);
  if (by) parts.push(`By ${by}.`);
  return parts.join(" ");
}

/** "3 Jan" for an ISO instant, on the BUSINESS clock; nothing when there is no deadline or no readable time zone (a day is never guessed on another clock). */
export function deadlineWords(deadline: string | null, timeZone?: string | null): string | undefined {
  if (!deadline || !timeZone) return undefined;
  const at = new Date(deadline);
  if (Number.isNaN(at.getTime())) return undefined;
  try {
    return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone }).format(at);
  } catch {
    return undefined;
  }
}

/** The ranked "Do next" rows, in the api's order (it ranks by score; this never re-sorts). */
export function doNextRows(items: readonly DoNextItem[] | undefined, timeZone?: string | null): NeedsYouRow[] {
  return (items ?? []).map((i) => ({ id: i.id, title: i.title, meta: doNextMeta(i, timeZone), verb: DO_NEXT_VERB[i.kind], href: doNextHref(i) }));
}

/** The api's rows first; a needs-you row joins only when no api row has its id or its link, and the card never holds more than the api's five. */
export function mergeDoNext(fromApi: NeedsYouRow[], extra: NeedsYouRow[], cap = 5): NeedsYouRow[] {
  const ids = new Set(fromApi.map((r) => r.id));
  const links = new Set(fromApi.map((r) => r.href).filter(Boolean));
  const novel = extra.filter((r) => !ids.has(r.id) && !(r.href && links.has(r.href)));
  return [...fromApi, ...novel].slice(0, cap);
}

// -- The plan's limits ----------------------------------------------------------------------------

const moneyOf = (m: Money | undefined): { value: number; currency: string } | undefined => (m && "value" in m ? { value: m.value, currency: m.currency } : undefined);

export interface LimitsView {
  /** "Planned ceiling 90% of 50,000 = 45,000". Absent when the ceiling is not known. */
  plannedCeiling?: { amount: string; ceiling: string; percent: number };
  dailyCap?: { amount: string; source: "default" | "owner"; sourceWords: string; basis: string[] };
  /** What the ad accounts spent beyond Peakhour's campaigns: a figure, or the reason it is not counted (never 0). */
  outside: { amount?: string; reason?: string };
  /** An estimate: the running campaigns' daily budgets times the part of the business's day that has gone. */
  today?: { amount: string; estimated: true };
  stateWords?: string;
  /** "not counted: LinkedIn (no reading yet)". */
  notCounted: string[];
  proposal?: { amount: number; currency: string; amountText: string; basis: string[] };
  businessTypeWords?: { type: BusinessType; basis: string[]; defaultUsed: boolean };
}

const STATE_WORDS: Record<HomeLimits["state"], string> = {
  ok: "Inside the planned ceiling",
  stop_raising: "At the planned ceiling: Peakhour has stopped raising budgets",
  full: "At the ceiling: Peakhour has stopped new spend",
};

export const BUSINESS_TYPE_WORDS: Record<BusinessType, string> = { store: "Online store", service_b2b: "Business-to-business service", local: "Local business", app: "App", other: "Other" };

/** The channel's name in words: "google_ads" is Google. Falls back to the key with underscores removed, never a guessed brand. */
export function channelWords(platform: string): string {
  const known: Record<string, string> = { meta: "Instagram and Facebook", google_ads: "Google", linkedin: "LinkedIn", x: "X", tiktok: "TikTok" };
  return known[platform] ?? platform.replace(/_/g, " ");
}

/** The limits block as the SpendCard shows it. Undefined when the api sent none (an older api, or the read failed): the card keeps its plain version. */
export function limitsView(limits: HomeLimits | undefined): LimitsView | undefined {
  if (!limits) return undefined;
  const ceiling = moneyOf(limits.ceiling);
  const planned = moneyOf(limits.plannedCeiling);
  const cap = moneyOf(limits.dailyCap.amount);
  const outside = moneyOf(limits.spend.outside);
  const today = moneyOf(limits.spend.today.amount);
  const proposal = limits.ceilingProposal ? moneyOf(limits.ceilingProposal.amount) : undefined;
  return {
    ...(planned && ceiling ? { plannedCeiling: { amount: formatMoney(planned.value, planned.currency), ceiling: formatMoney(ceiling.value, ceiling.currency), percent: Math.round(limits.planFraction * 100) } } : {}),
    ...(cap
      ? { dailyCap: { amount: formatMoney(cap.value, cap.currency), source: limits.dailyCap.source, sourceWords: limits.dailyCap.source === "owner" ? "set by you" : "Peakhour's starting rule", basis: limits.dailyCap.basis } }
      : {}),
    outside: outside
      ? { amount: formatMoney(outside.value, outside.currency) }
      : { reason: limits.spend.outside && "absent" in limits.spend.outside ? `Not counted: ${limits.spend.outside.absent.replace(/_/g, " ")}` : "Not counted" },
    ...(today ? { today: { amount: formatMoney(today.value, today.currency), estimated: true as const } } : {}),
    stateWords: STATE_WORDS[limits.state],
    notCounted: limits.spend.notCounted.map((n) => `${channelWords(n.platform)}: ${n.reason === "unsupported" ? "Peakhour cannot read this account's spend yet" : "no reading yet"}`),
    ...(limits.ceilingProposal && proposal ? { proposal: { amount: proposal.value, currency: proposal.currency, amountText: formatMoney(proposal.value, proposal.currency), basis: limits.ceilingProposal.basis } } : {}),
    businessTypeWords: { type: limits.businessType.value, basis: limits.businessType.basis, defaultUsed: limits.businessType.default },
  };
}

// -- A new business -------------------------------------------------------------------------------------

/**
 * A plan with nothing running yet: no spend this month, nothing in the feed, no campaign committed to a daily budget. Tiles and charts of zeros
 * would say nothing, so the page shows the starting plan instead. Unknown is not new: a spend that could not be read keeps the normal page.
 */
export function isNewBusiness(home: HomeResponse): boolean {
  const spent = moneyOf(home.pacing.spentThisMonth);
  if (!spent || spent.value > 0) return false;
  if (home.feed.length > 0) return false;
  const windowSpend = figureValue(kpiOf(home, "spend")?.figure);
  if (windowSpend === undefined || windowSpend > 0) return false;
  const committed = moneyOf(home.pacing.limits?.committedDaily);
  if (committed && committed.value > 0) return false;
  return true;
}

/** Where Peakhour starts, by type of business (lane E drafts the plan itself; this is the one-line version shown before it is confirmed). */
export const STARTING_PLAN: Record<BusinessType, { headline: string; lines: string[] }> = {
  store: { headline: "For an online store", lines: ["Show products to people who already visited, on Instagram and Facebook.", "Run Google Search on your product names."] },
  service_b2b: { headline: "For a business-to-business service", lines: ["Run a lead form on LinkedIn and Facebook.", "Run Google Search on what your clients ask for."] },
  local: { headline: "For a local business", lines: ["Run Google local ads for calls, bookings and visits.", "Run Instagram offers for people nearby."] },
  app: { headline: "For an app", lines: ["Run installs on the channels where your users are."] },
  other: { headline: "For your business", lines: ["Start with one channel and a small test, then add more as results arrive."] },
};

/** What the first-run wizard calls the four answers; bookings and calls are leads there. */
export function wantMoreOfKind(kind: OutcomeKind): WantMore {
  return kind === "sales" ? "orders" : kind === "awareness" ? "awareness" : kind === "traffic" ? "visits" : "leads";
}

/** Where "Set up your plan for ..." goes: the wizard, with the picked answer preselected. */
export const startPlanHref = (kind: OutcomeKind): string => `${FIRST_RUN_ROUTE}?want=${wantMoreOfKind(kind)}`;

/** `?want=` on the start page: only the four answers the wizard knows; anything else is ignored. */
export function wantMoreParam(v: string | string[] | undefined): WantMore | undefined {
  const one = Array.isArray(v) ? v[0] : v;
  return one === "orders" || one === "leads" || one === "awareness" || one === "visits" ? one : undefined;
}

/** What do you want more of? The answers are the goal kinds a business can start on; each leads to the first-run wizard with that answer preselected. */
export const WANT_MORE_OF: Array<{ kind: OutcomeKind; label: string }> = [
  { kind: "sales", label: "Sales" },
  { kind: "leads", label: "Leads" },
  { kind: "bookings", label: "Bookings" },
  { kind: "calls", label: "Calls" },
  { kind: "awareness", label: "People who know you" },
  { kind: "traffic", label: "Visits to your site" },
];

// -- What Peakhour did: ran alone, or asked -----------------------------------------------------------------

/**
 * How the decision behind a feed row ran: the api's own word for it (`ranMode`, worked out from the decision's status, decider and whether it needed a person), never inferred
 * here from a list of decisions. A row with none (no decision, or the api is unsure) says nothing.
 */
export const RAN_MODE_WORDS: Record<FeedRanMode, string> = { alone: "Ran on its own", approved: "You approved it", waiting: "Waiting for you" };

/** The autonomy dial in the merchant's words ("Asks you first"), for the line above the feed. */
export const AUTONOMY_WORDS: Record<0 | 1 | 2 | 3, string> = { 0: "Watching only", 1: "Suggests, you decide", 2: "Acts, then tells you", 3: "Runs on its own" };

// -- Rules shown on the page --------------------------------------------------------------------------------

export interface RuleRow {
  label: string;
  /** "3 times the goal cost per result". */
  value: string;
  basis: string[];
  /** A documented starting default (nothing of the business's own to derive it from). */
  isDefault: boolean;
}

const fig = (label: string, f: RuleFigure, show: (n: number) => string): RuleRow => ({ label, value: show(f.value), basis: f.basis, isDefault: f.default });

export interface GoalRuleRows {
  goalId: string;
  label: string;
  primary: boolean;
  /** "Based on 3 running campaigns; the figures are those of the slowest, Spring sale (0.4 results a day)." Absent when nothing is judged. */
  basedOn?: string;
  pause: RuleRow[] | { absent: string };
  test: RuleRow[];
}

const basedOnWords = (b: { campaignCount: number; slowest: { name: string; resultsPerDay: number } } | undefined, unit: string): string | undefined => {
  if (!b) return undefined;
  const rate = Math.round(b.slowest.resultsPerDay * 100) / 100;
  return b.campaignCount === 1
    ? `Based on its one running campaign, ${b.slowest.name} (${formatCount(rate)} ${unit} a day).`
    : `Based on ${b.campaignCount} running campaigns; the figures are those of the slowest, ${b.slowest.name} (${formatCount(rate)} ${unit} a day).`;
};

/** The rule rows for "The rules behind each automatic action", one block per active goal: pause, then the test. A rule the api could not derive says why instead. */
export function ruleRows(r: HomeRulesResponse): GoalRuleRows[] {
  const days = (n: number) => `${formatCount(n)} ${n === 1 ? "day" : "days"}`;
  return r.goals.map((g: GoalRules) => {
    const pause =
      "absent" in g.pause
        ? { absent: g.pause.absent }
        : [
            fig("Not judged before it has spent", g.pause.minSpend, (n) => formatMoney(n, r.currency)),
            fig("Judged over the last", g.pause.lookbackDays, days),
            fig("Paused when it costs more than", g.pause.tolerance, (n) => `${n.toFixed(2).replace(/\.?0+$/, "")} ${n === 1 ? "time" : "times"} your goal`),
          ];
    const t = g.test;
    const test: RuleRow[] = [
      fig("A test runs at least", t.minDays, days),
      fig("Each version needs", t.minResultsPerArm, (n) => `${formatCount(n)} results`),
      { label: "The winner is read on", value: t.measure.value === "clicks" ? "cost per click" : "cost per result", basis: t.measure.basis, isDefault: t.measure.default },
    ];
    const based = "absent" in g.pause ? t.basedOn : g.pause.basedOn;
    return { goalId: g.goalId, label: g.label, primary: g.primary, ...(based ? { basedOn: basedOnWords(based, unitFor(g.goalKind).many) } : {}), pause, test };
  });
}

// -- How orders from ads are counted --------------------------------------------------------------------------

export interface TrackingLine {
  id: string;
  text: string;
}

export interface TrackingCardModel {
  /** Orders credited to ads / orders that happened, or the reason it cannot be said. */
  headline: string;
  lines: TrackingLine[];
  /** Channels whose click time Peakhour cannot read, so "latest paid click wins" cannot decide between them. */
  latestWinsMissing: string[];
}

/** The tracking card: how many orders were credited, how many by a utm tag alone, how many clicked ads on two channels, and per channel whether "latest click wins" can fire. */
export function trackingCard(t: TrackingSummary | undefined): TrackingCardModel | undefined {
  if (!t) return undefined;
  const a = t.attribution;
  if (!("credited" in a)) return { headline: `Not available: ${a.reason}`, lines: [], latestWinsMissing: [] };
  const plural = (n: number, one: string, many: string) => `${formatCount(n)} ${n === 1 ? one : many}`;
  const lines: TrackingLine[] = [
    { id: "credited", text: `${plural(a.credited, "order", "orders")} credited to a paid click, out of ${formatCount(a.total)} in the last ${a.windowDays} days.` },
  ];
  if (a.byUtm !== undefined) lines.push({ id: "utm", text: `${plural(a.byUtm, "order", "orders")} credited from a paid link tag (utm) with no click id.` });
  if (a.multiChannel !== undefined) {
    lines.push({
      id: "multi",
      text: a.multiChannel > 0 ? `${plural(a.multiChannel, "order", "orders")} came from people who clicked ads on two channels; each is credited to the latest paid click.` : "No order came from people who clicked ads on two channels.",
    });
  }
  if (a.waiting > 0) lines.push({ id: "waiting", text: `${plural(a.waiting, "order is", "orders are")} still settling and not counted yet.` });
  const missing = (a.latestWins ?? []).filter((l) => !l.latestWinsReady).map((l) => channelWords(l.channel));
  if (missing.length > 0) {
    lines.push({ id: "latest", text: `When someone clicked ads on several channels, "latest click wins" needs each channel's click time. Not available from: ${missing.join(", ")}. Those orders stay uncredited rather than guessed.` });
  }
  return { headline: `${formatCount(a.credited)} of ${formatCount(a.total)} orders credited to ads`, lines, latestWinsMissing: missing };
}

export { setupSteps, stepsLeft, stepsLeftWords, type SetupStep } from "@/lib/growth-setup";
