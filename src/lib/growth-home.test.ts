import { afterEach, describe, expect, it } from "vitest";
import { setNumberLocale } from "./number-format";
import { FIXTURE_HOME, FIXTURE_RULES } from "@/lib/growth-v2-fixtures";
import type { DoNextItem, GoalRules, HomeLimits, HomeResponse, HomeRulesResponse, OutcomeKind } from "@/lib/api/growth-v2";
import type { TrackingSummary } from "@/lib/api/growth";
import { goalChips, goalTiles, doNextRows, isNewBusiness, limitsView, ruleRows, setupSteps, stepsLeft, trackingCard, RAN_MODE_WORDS, deadlineWords, REACH_NOT_REPORTED, STARTING_PLAN, doNextHref } from "./growth-home";
import { growthNav } from "./growth-v2-nav";

const fig = (value: number) => ({ value });
const money = (value: number, currency = "INR") => ({ value, currency });

/** A home read for a goal kind, with the kpis a business of that kind would have. */
function homeOf(kind: OutcomeKind, o: { count?: number; spend?: number; eff?: number; metric?: "cost_per_outcome" | "roas"; currency?: string; extraKpis?: HomeResponse["kpis"] } = {}): HomeResponse {
  const currency = o.currency ?? "INR";
  const kpis: HomeResponse["kpis"] = [
    { key: "outcomes", label: "x", figure: o.count === undefined ? { absent: "no_reading" } : fig(o.count), change: fig(0.1) },
    { key: "spend", label: "Spend", figure: o.spend === undefined ? { absent: "no_spend_read" } : fig(o.spend), change: fig(0.2) },
    { key: o.metric ?? "cost_per_outcome", label: "Cost", figure: o.eff === undefined ? { absent: "no_cost" } : fig(o.eff), change: fig(-0.05) },
    ...(o.extraKpis ?? []),
  ];
  return {
    ...FIXTURE_HOME,
    outcome: { kind, label: kind, optimizeFor: "count" },
    efficiency: { ...FIXTURE_HOME.efficiency, metric: o.metric ?? "cost_per_outcome", you: o.eff === undefined ? { absent: "no_cost" } : fig(o.eff) },
    kpis,
    salesFromAds: undefined,
    pacing: { ...FIXTURE_HOME.pacing, spentThisMonth: money(o.spend ?? 0, currency), monthlyCeiling: money(50_000, currency), limits: undefined },
    goals: { items: [], monthSoFar: { absent: "x" } },
  };
}

const labels = (t: Array<{ label: string }>) => t.map((x) => x.label);

afterEach(() => setNumberLocale(undefined));

describe("goalTiles: the four tiles follow the goal kind", () => {
  it("orders: sales from ads, spend, return, cost per order (the existing tiles)", () => {
    const t = goalTiles({ ...homeOf("sales", { count: 40, spend: 8000, eff: 200 }), salesFromAds: { value: money(32000), orders: fig(40), change: fig(0.1), basis: "b" } }, "vs before", "last 28 days");
    expect(labels(t)).toEqual(["Sales from ads", "Ad spend", "Return", "Cost per order"]);
  });

  it("leads: leads, spend, cost per lead, leads accepted (not reported, never 0)", () => {
    const t = goalTiles(homeOf("leads", { count: 12, spend: 6000, eff: 500 }), "", "last 28 days");
    expect(labels(t)).toEqual(["Leads", "Ad spend", "Cost per lead", "Leads accepted"]);
    expect(t[3]).toMatchObject({ na: expect.stringContaining("Not reported") });
    expect(t[3]!.value).toBeUndefined();
    expect(t[0]!.value).toBe("12");
  });

  it("leads accepted shows a figure when the api sends one", () => {
    const t = goalTiles(homeOf("leads", { count: 12, spend: 6000, eff: 500, extraKpis: [{ key: "leads_accepted", label: "a", figure: fig(7) }] }), "", "w");
    expect(t[3]).toMatchObject({ label: "Leads accepted", value: "7" });
  });

  it("awareness: reach is not stored, so reached, cost per 1,000 and seen 3+ times say 'not reported'; spend still shows", () => {
    const t = goalTiles(homeOf("awareness", { spend: 9000 }), "", "last 7 days");
    expect(labels(t)).toEqual(["People reached", "Ad spend", "Cost per 1,000 reached", "Seen 3+ times"]);
    expect(t[0]).toMatchObject({ na: REACH_NOT_REPORTED });
    expect(t[1]!.value).toContain("9,000");
    expect(t[2]).toMatchObject({ na: REACH_NOT_REPORTED });
    expect(t[3]).toMatchObject({ na: REACH_NOT_REPORTED });
    expect(t.filter((x) => x.value === "0" || x.value === "₹0")).toHaveLength(0);
  });

  it("awareness shows cost per 1,000 when the api does give a figure (a channel that reports reach)", () => {
    setNumberLocale(undefined, "INR"); // an INR business with no person format and no country (what the provider passes): Indian grouping
    const t = goalTiles(homeOf("awareness", { count: 250_000, spend: 5000, eff: 20 }), "", "w");
    expect(t[0]).toMatchObject({ label: "People reached", value: "2,50,000" });
    expect(t[2]).toMatchObject({ label: "Cost per 1,000 reached" });
    expect(String(t[2]!.value)).toContain("20");
  });

  it("traffic: visits, spend, cost per visit, stayed and read", () => {
    const t = goalTiles(homeOf("traffic", { count: 900, spend: 4500, eff: 5 }), "", "w");
    expect(labels(t)).toEqual(["Visits", "Ad spend", "Cost per visit", "Stayed and read"]);
    expect(t[0]!.value).toBe("900");
    expect(String(t[2]!.value)).toContain("5");
    expect(t[3]).toMatchObject({ na: expect.stringContaining("Not reported") });
  });

  it("traffic with no visit count says why, not 0", () => {
    const t = goalTiles(homeOf("traffic", { spend: 100 }), "", "w");
    expect(t[0]).toMatchObject({ na: "No reading" });
    expect(t[2]).toMatchObject({ na: "No cost" });
  });

  it.each<[OutcomeKind, string]>([
    ["bookings", "Cost per booking"],
    ["calls", "Cost per call"],
    ["store_visits", "Cost per store visit"],
    ["app_installs", "Cost per install"],
  ])("%s: its count, spend and %s", (kind, costLabel) => {
    const t = goalTiles(homeOf(kind, { count: 3, spend: 300, eff: 100 }), "", "w");
    expect(t).toHaveLength(3);
    expect(t[2]!.label).toBe(costLabel);
  });

  it("a goal on return (roas) with no cost: works the cost out only from a real count and spend", () => {
    const t = goalTiles(homeOf("bookings", { count: 4, spend: 400, metric: "roas", eff: 3 }), "", "w");
    expect(t[2]).toMatchObject({ label: "Cost per booking" });
    expect(String(t[2]!.value)).toContain("100");
    const none = goalTiles(homeOf("bookings", { count: 0, spend: 400, metric: "roas", eff: 3 }), "", "w");
    expect(none[2]!.value).toBeUndefined();
  });
});

describe("goalChips", () => {
  it("one chip per goal, with the kind's own words and this month's count", () => {
    const chips = goalChips({ ...FIXTURE_HOME });
    expect(chips.map((c) => c.id)).toEqual(["treks", "stays"]);
    expect(chips[0]).toMatchObject({ kindWord: "bookings", progress: "34 bookings this month", primary: true });
    expect(chips[1]!.progress).toBe("12 leads this month");
  });
  it("an awareness goal with no count says reach is not reported; a scheduled one says not started", () => {
    const home = {
      ...FIXTURE_HOME,
      goals: {
        monthSoFar: { absent: "x" },
        items: [
          { ...FIXTURE_HOME.goals.items[0]!, kind: "awareness" as const, soFar: { absent: "no" } },
          { ...FIXTURE_HOME.goals.items[1]!, status: "scheduled" as const },
        ],
      },
    };
    const chips = goalChips(home);
    expect(chips[0]!.progress).toBe("reach not reported");
    expect(chips[1]!.progress).toBe("not started");
  });
});

describe("doNextRows", () => {
  const item = (o: Partial<DoNextItem>): DoNextItem => ({ id: "i", kind: "approval", title: "t", why: "Because.", valueAtStake: null, deadline: null, target: { type: "decision", id: "d1" }, score: 1, ...o });
  it("keeps the api's order (it ranks by score; the page never re-sorts)", () => {
    const rows = doNextRows([item({ id: "low", score: 1 }), item({ id: "high", score: 99 })]);
    expect(rows.map((r) => r.id)).toEqual(["low", "high"]);
  });
  it("each row has the why, the money at stake in its own currency, and one verb", () => {
    const r = doNextRows([item({ kind: "deadline", target: { type: "stock", id: "p" }, valueAtStake: { amount: 12000.5, currency: "GBP", basis: "last 28 days of sales" } })])[0]!;
    expect(r.meta).toContain("Because.");
    expect(r.meta).toContain("£12,001");
    expect(r.meta).toContain("last 28 days of sales");
    expect(r.verb).toBe("Look at stock");
    expect(r.href).toBe("/dashboard/commerce/stock");
  });
  it("an item with no money says none, and nothing is invented", () => {
    expect(doNextRows([item({})])[0]!.meta).toBe("Because.");
  });
  it("each target type goes to its screen", () => {
    expect(doNextHref(item({ target: { type: "decision", id: "a b" } }))).toBe("/dashboard/growth/decisions?item=a%20b");
    expect(doNextHref(item({ target: { type: "tracking" } }))).toBe("/dashboard/growth/campaigns/tracking");
    expect(doNextHref(item({ target: { type: "plan" } }))).toBe("/dashboard/growth/goals");
    expect(doNextHref(item({ target: { type: "decision" } }))).toBe("/dashboard/growth/decisions");
  });
  it("nothing to do is an empty list, and an older api (no doNext) is too", () => {
    expect(doNextRows([])).toEqual([]);
    expect(doNextRows(undefined)).toEqual([]);
  });
});

const limits = (o: Partial<HomeLimits> = {}): HomeLimits => ({
  ceiling: money(50_000),
  plannedCeiling: money(45_000),
  planFraction: 0.9,
  fraction: 0.4,
  state: "ok",
  projectedMonth: money(20_000),
  dailyCap: { amount: money(2500), source: "default", basis: ["5% of the ceiling a day"] },
  committedDaily: money(1200),
  spend: {
    peakhour: money(9000),
    outside: money(1500),
    today: { amount: money(700), estimated: true },
    soFar: money(10_500),
    notCounted: [],
  },
  businessType: { value: "store", basis: ["It sells products online."], default: false },
  ...o,
});

describe("limitsView", () => {
  it("shows the planned ceiling at its percent, the daily cap and where it came from, the outside spend and the estimate", () => {
    const v = limitsView(limits())!;
    expect(v.plannedCeiling).toEqual({ amount: "₹45,000", ceiling: "₹50,000", percent: 90 });
    expect(v.dailyCap).toMatchObject({ amount: "₹2,500", source: "default", sourceWords: "Peakhour's starting rule" });
    expect(v.outside).toEqual({ amount: "₹1,500" });
    expect(v.today).toEqual({ amount: "₹700", estimated: true });
    expect(v.stateWords).toMatch(/Inside/);
  });
  it("an owner's own cap says so", () => {
    expect(limitsView(limits({ dailyCap: { amount: money(900), source: "owner", basis: [] } }))!.dailyCap!.sourceWords).toBe("set by you");
  });
  it("outside spend that could not be read is a reason, never 0", () => {
    const v = limitsView(limits({ spend: { ...limits().spend, outside: { absent: "no_channel_account_read" } } }))!;
    expect(v.outside.amount).toBeUndefined();
    expect(v.outside.reason).toBe("Not counted: no channel account read");
  });
  it("lists every channel that is not counted, by the app's name", () => {
    const v = limitsView(limits({ spend: { ...limits().spend, notCounted: [{ platform: "linkedin", reason: "unsupported", note: "n" }, { platform: "google_ads", reason: "no_reading_yet", note: "n" }] } }))!;
    expect(v.notCounted).toEqual(["LinkedIn: Peakhour cannot read this account's spend yet", "Google: no reading yet"]);
  });
  it("the states read in words", () => {
    expect(limitsView(limits({ state: "stop_raising" }))!.stateWords).toMatch(/stopped raising/);
    expect(limitsView(limits({ state: "full" }))!.stateWords).toMatch(/stopped new spend/);
  });
  it("a ceiling proposal carries its amount, currency and reasons; none is none", () => {
    const v = limitsView(limits({ ceilingProposal: { amount: money(60_000, "GBP"), basis: ["8% of the last 90 days of sales"], proposedAt: "2026-12-18T00:00:00Z" } }))!;
    expect(v.proposal).toMatchObject({ amount: 60_000, currency: "GBP", amountText: "£60,000", basis: ["8% of the last 90 days of sales"] });
    expect(limitsView(limits())!.proposal).toBeUndefined();
  });
  it("an absent ceiling gives no planned-ceiling line, and no limits block gives nothing", () => {
    expect(limitsView(limits({ ceiling: { absent: "x" }, plannedCeiling: { absent: "x" } }))!.plannedCeiling).toBeUndefined();
    expect(limitsView(undefined)).toBeUndefined();
  });
  it.each([["store"], ["service_b2b"], ["local"], ["app"], ["other"]] as const)("business type %s has a starting plan in words", (t) => {
    expect(limitsView(limits({ businessType: { value: t, basis: [], default: true } }))!.businessTypeWords).toMatchObject({ type: t, defaultUsed: true });
    expect(STARTING_PLAN[t].lines.length).toBeGreaterThan(0);
  });
});

describe("isNewBusiness: nothing running yet", () => {
  const fresh = (o: Partial<HomeResponse> = {}): HomeResponse => ({ ...homeOf("sales", { count: 0, spend: 0 }), feed: [], ...o });
  it("true with no spend, no feed and no committed budget", () => {
    expect(isNewBusiness(fresh())).toBe(true);
    expect(isNewBusiness(fresh({ pacing: { ...fresh().pacing, limits: limits({ committedDaily: money(0) }) } }))).toBe(true);
  });
  it("false once anything has run, been done, or is committed", () => {
    expect(isNewBusiness({ ...fresh(), pacing: { ...fresh().pacing, spentThisMonth: money(10) } })).toBe(false);
    expect(isNewBusiness(fresh({ feed: [{ at: "2026-12-01T00:00:00Z", kind: "check", title: "Checked" }] }))).toBe(false);
    expect(isNewBusiness(fresh({ pacing: { ...fresh().pacing, limits: limits({ committedDaily: money(500) }) } }))).toBe(false);
    expect(isNewBusiness({ ...fresh(), kpis: fresh().kpis.map((k) => (k.key === "spend" ? { ...k, figure: fig(5) } : k)) })).toBe(false);
  });
  it("unknown is not new: a spend that could not be read keeps the normal page", () => {
    expect(isNewBusiness({ ...fresh(), pacing: { ...fresh().pacing, spentThisMonth: { absent: "no_read" } } })).toBe(false);
    expect(isNewBusiness({ ...fresh(), kpis: fresh().kpis.map((k) => (k.key === "spend" ? { ...k, figure: { absent: "x" } } : k)) })).toBe(false);
  });
});

describe("ruleRows: four very different businesses, one block per goal", () => {
  const goal = (o: Partial<GoalRules> = {}): GoalRules => ({
    goalId: "main",
    label: "Main",
    primary: true,
    goalKind: "sales",
    pause: { minSpend: { value: 600, basis: ["3 times your 200 cost per order"], default: false }, lookbackDays: { value: 3, basis: ["10 results arrive in 3 days"], default: false }, tolerance: { value: 1.4, basis: ["ordinary volume"], default: false }, daysToMinSpend: 1, basedOn: { campaignCount: 1, slowest: { name: "Spring sale", resultsPerDay: 40 } } },
    test: { minDays: { value: 7, basis: ["a week holds every weekday once"], default: true }, minResultsPerArm: { value: 20, basis: ["20 results"], default: true }, measure: { value: "results", basis: ["enough"], default: false }, nearerMeasure: false, daysToEnough: 7 },
    ...o,
  });
  const rules = (goals: GoalRules[], o: Partial<HomeRulesResponse> = {}): HomeRulesResponse => ({ currency: "INR", level: 2, goals, ...o });
  const pauseRows = (r: ReturnType<typeof ruleRows>[number]) => r.pause as Array<{ label: string; value: string; isDefault: boolean }>;

  it("a high-volume store: short look-back, plain tolerance, read on results, based on its one campaign", () => {
    const r = ruleRows(rules([goal()]))[0]!;
    expect(pauseRows(r)[1]).toMatchObject({ label: "Judged over the last", value: "3 days" });
    expect(pauseRows(r)[2]!.value).toBe("1.4 times your goal");
    expect(r.test[2]).toMatchObject({ value: "cost per result" });
    expect(r.basedOn).toBe("Based on its one running campaign, Spring sale (40 orders a day).");
  });
  it("a low-volume B2B lead form (GBP): long look-back, wide tolerance, the winner read on cost per click, the slowest of three campaigns named", () => {
    const g = goal({
      goalKind: "leads",
      pause: { minSpend: { value: 450, basis: [], default: false }, lookbackDays: { value: 14, basis: [], default: false }, tolerance: { value: 2.2, basis: [], default: false }, daysToMinSpend: 6, basedOn: { campaignCount: 3, slowest: { name: "Brochure form", resultsPerDay: 0.4 } } },
      test: { minDays: { value: 7, basis: [], default: true }, minResultsPerArm: { value: 20, basis: [], default: true }, measure: { value: "clicks", basis: ["about 3 results expected in 28 days"], default: false }, nearerMeasure: true, daysToEnough: null },
    });
    const r = ruleRows(rules([g], { currency: "GBP" }))[0]!;
    expect(pauseRows(r)[0]!.value).toBe("£450");
    expect(pauseRows(r)[1]!.value).toBe("14 days");
    expect(pauseRows(r)[2]!.value).toBe("2.2 times your goal");
    expect(r.test[2]!.value).toBe("cost per click");
    expect(r.basedOn).toBe("Based on 3 running campaigns; the figures are those of the slowest, Brochure form (0.4 leads a day).");
  });
  it("local calls: a starting default is flagged as one", () => {
    const g = goal({ goalKind: "calls", pause: { minSpend: { value: 300, basis: ["no cost goal of its own yet"], default: true }, lookbackDays: { value: 7, basis: [], default: true }, tolerance: { value: 1.4, basis: [], default: true }, daysToMinSpend: null, basedOn: { campaignCount: 1, slowest: { name: "Calls", resultsPerDay: 2 } } } });
    expect(pauseRows(ruleRows(rules([g]))[0]!).every((x) => x.isDefault)).toBe(true);
  });
  it("a new business with nothing to judge: the pause rule says why; the test rule still shows; no 'based on'", () => {
    const g = goal({ pause: { absent: "No campaign is running for this goal yet, so there is nothing to judge." }, test: { ...goal().test } });
    const r = ruleRows(rules([g]))[0]!;
    expect(r.pause).toEqual({ absent: "No campaign is running for this goal yet, so there is nothing to judge." });
    expect(r.test).toHaveLength(3);
    expect(r.basedOn).toBeUndefined();
  });
  it("several goals: one block each, in the api's order, the main goal marked", () => {
    const r = ruleRows(rules([goal({ goalId: "a", label: "Sales" }), goal({ goalId: "b", label: "Leads", primary: false, goalKind: "leads" })]));
    expect(r.map((x) => [x.goalId, x.label, x.primary])).toEqual([["a", "Sales", true], ["b", "Leads", false]]);
  });
});

describe("feed words and deadlines", () => {
  it("each ranMode has words; the api's silence (no ranMode) is silence", () => {
    expect(RAN_MODE_WORDS).toEqual({ alone: "Ran on its own", approved: "You approved it", waiting: "Waiting for you" });
  });
  it("a deadline is shown on the business's own clock; with no readable clock it is left out, never guessed", () => {
    // 20:30 UTC on 2 Jan is already 3 Jan in India, still 2 Jan in London.
    expect(deadlineWords("2027-01-02T20:30:00Z", "Asia/Kolkata")).toBe("3 Jan");
    expect(deadlineWords("2027-01-02T20:30:00Z", "Europe/London")).toBe("2 Jan");
    expect(deadlineWords("2027-01-02T20:30:00Z", null)).toBeUndefined();
    expect(deadlineWords("2027-01-02T20:30:00Z", "Not/AZone")).toBeUndefined();
    expect(deadlineWords(null, "Asia/Kolkata")).toBeUndefined();
    expect(deadlineWords("garbage", "Asia/Kolkata")).toBeUndefined();
  });
  it("Do next says 'By 3 Jan.' when it has a deadline and a clock", () => {
    const i: DoNextItem = { id: "i", kind: "deadline", title: "t", why: "Stock runs out.", valueAtStake: null, deadline: "2027-01-02T20:30:00Z", target: { type: "stock" }, score: 1 };
    expect(doNextRows([i], "Asia/Kolkata")[0]!.meta).toBe("Stock runs out. By 3 Jan.");
    expect(doNextRows([i])[0]!.meta).toBe("Stock runs out.");
  });
});

describe("trackingCard", () => {
  const summary = (a: Partial<Extract<TrackingSummary["attribution"], { available: true }>>): TrackingSummary => ({
    window: "28d",
    attribution: { available: true, windowDays: 28, total: 100, decided: 90, credited: 60, notPlaced: 30, waiting: 10, creditedByChannel: [], reasons: [], ...a },
    eventsLast24h: { available: false, reason: "x" },
    clickCapture: { available: false, reason: "x" },
    tags: { available: false, reason: "x" },
  });
  it("says how many orders were credited, by utm, on two channels, and still settling", () => {
    const m = trackingCard(summary({ byUtm: 8, multiChannel: 5, latestWins: [{ channel: "meta", latestWinsReady: true }] }))!;
    expect(m.headline).toBe("60 of 100 orders credited to ads");
    const text = m.lines.map((l) => l.text).join("\n");
    expect(text).toContain("8 orders credited from a paid link tag");
    expect(text).toContain("5 orders came from people who clicked ads on two channels");
    expect(text).toContain("10 orders are still settling");
    expect(m.latestWinsMissing).toEqual([]);
  });
  it("names the channels whose click time is not read, so latest click wins cannot decide between them", () => {
    const m = trackingCard(summary({ multiChannel: 0, byUtm: 0, latestWins: [{ channel: "meta", latestWinsReady: true }, { channel: "google_ads", latestWinsReady: false }, { channel: "tiktok", latestWinsReady: false }] }))!;
    expect(m.latestWinsMissing).toEqual(["Google", "TikTok"]);
    expect(m.lines.map((l) => l.text).join("\n")).toContain("Not available from: Google, TikTok");
    expect(m.lines.map((l) => l.text).join("\n")).toContain("No order came from people who clicked ads on two channels");
  });
  it("an older api with none of the new fields still reads; an unavailable read says why", () => {
    expect(trackingCard(summary({}))!.lines.map((l) => l.id)).toEqual(["credited", "waiting"]);
    expect(trackingCard({ ...summary({}), attribution: { available: false, reason: "orders could not be read" } })!.headline).toBe("Not available: orders could not be read");
    expect(trackingCard(undefined)).toBeUndefined();
  });
  it("one order is singular", () => {
    expect(trackingCard(summary({ credited: 1, total: 1, waiting: 0, byUtm: 1, multiChannel: 1 }))!.lines.map((l) => l.text).join(" ")).toContain("1 order credited");
  });
});

describe("setupSteps", () => {
  const rules = (o: { connected?: boolean; signal?: string; tz?: string | null; mandate?: boolean }) =>
    ({
      mandate: o.mandate ? FIXTURE_RULES.mandate : undefined,
      guardrails: { ...FIXTURE_RULES.guardrails, timeZone: o.tz === undefined ? "Asia/Kolkata" : o.tz },
      connections: [{ platform: "meta", connected: o.connected ?? true, currencyMismatch: false, signal: o.signal as never }],
    }) as unknown as Parameters<typeof setupSteps>[0];
  it("unknown while loading: no steps, never a guess", () => {
    expect(setupSteps(undefined)).toBeUndefined();
    expect(stepsLeft(undefined)).toBeUndefined();
  });
  it("a business with nothing done has four steps left", () => {
    expect(stepsLeft(setupSteps(rules({ connected: false, tz: null })))).toBe(4);
  });
  it("done when connected, clock set, signal chosen and plan started", () => {
    expect(stepsLeft(setupSteps(rules({ signal: "ready", mandate: true })))).toBe(0);
  });
  it("a connected channel whose result signal is not chosen is one step left", () => {
    const s = setupSteps(rules({ signal: "needed", mandate: true }))!;
    expect(stepsLeft(s)).toBe(1);
    expect(s.find((x) => !x.done)!.id).toBe("result_signal");
  });
  it("accepting untracked is a choice", () => {
    expect(stepsLeft(setupSteps(rules({ signal: "untracked_accepted", mandate: true })))).toBe(0);
  });
});

describe("nav: Get started sits right after Home once there is a plan", () => {
  it("is second, and absent steps do not move the others", () => {
    expect(growthNav("present").slice(0, 2).map((i) => i.label)).toEqual(["Home", "Get started"]);
  });
});
