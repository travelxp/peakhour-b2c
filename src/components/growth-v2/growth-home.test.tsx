import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { FIXTURE_HOME } from "@/lib/growth-v2-fixtures";
import type { DoNextItem, GoalRules, HomeLimits, HomeResponse, HomeRulesResponse, HomeScreenData, OutcomeKind } from "@/lib/api/growth-v2";
import type { TrackingSummary } from "@/lib/api/growth";

/** GH-home render tests: every block in every state, and the page body for every goal kind. Hooks are stubbed; the markup is what the merchant would read. */

const h = vi.hoisted(() => ({
  decisions: { data: undefined as unknown, isError: false, refetch: () => {} },
  counts: { data: undefined as unknown },
  needs: { byPillar: { growth: [] as unknown[] } },
  tracking: { data: undefined as unknown, isError: false, refetch: () => {} },
  rulesRead: { data: undefined as unknown, isError: false, refetch: () => {} },
  rules: { data: undefined as unknown },
  canSpend: true as boolean | undefined,
}));

vi.mock("next/link", () => ({ default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => <a href={href} {...r}>{children}</a> }));
vi.mock("@/hooks/use-needs-you", () => ({ useNeedsYou: () => h.needs }));
vi.mock("@/hooks/use-can-spend", () => ({ useCanSpend: () => h.canSpend }));
vi.mock("@/hooks/use-tracking-summary", () => ({ useTrackingSummary: () => h.tracking }));
vi.mock("@/hooks/use-growth-setup", () => ({ useGrowthSetup: () => ({ steps: undefined, left: 2 }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/api/growth-v2", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/growth-v2")>()),
  useGrowthV2Decisions: () => h.decisions,
  useGrowthV2DecisionCounts: () => h.counts,
  useGrowthV2HomeRules: () => h.rulesRead,
  useGrowthV2Rules: () => h.rules,
  usePatchRules: () => ({ mutate: () => {}, isPending: false }),
}));

const { HomeBody, GrowthDoNext } = await import("./growth-home");
const { SpendCard, TrackingCard, RulesCard, DoNextCard, NewBusinessCard, GetStartedButton, GoalStrip } = await import("./growth-home-parts");
const { SetupStepsView } = await import("./setup-steps-screen");
const { doNextRows, mergeDoNext, wantMoreOfKind, wantMoreParam, startPlanHref } = await import("@/lib/growth-home");
const { spendPace } = await import("@/lib/growth-console");

const html = (n: React.ReactElement) => renderToStaticMarkup(n);
const fig = (value: number) => ({ value });
const money = (value: number, currency = "INR") => ({ value, currency });

const limits = (o: Partial<HomeLimits> = {}): HomeLimits => ({
  ceiling: money(50_000),
  plannedCeiling: money(45_000),
  planFraction: 0.9,
  fraction: 0.4,
  state: "ok",
  projectedMonth: money(20_000),
  dailyCap: { amount: money(2500), source: "default", basis: ["5% of the ceiling a day"] },
  committedDaily: money(1200),
  spend: { peakhour: money(9000), outside: money(1500), today: { amount: money(700), estimated: true }, soFar: money(10_500), notCounted: [{ platform: "linkedin", reason: "unsupported", note: "n" }] },
  businessType: { value: "store", basis: ["It sells products online."], default: false },
  ...o,
});

function home(kind: OutcomeKind, o: { count?: number; spend?: number; eff?: number; currency?: string; feed?: HomeResponse["feed"]; limits?: HomeLimits; doNext?: DoNextItem[] } = {}): HomeScreenData {
  const currency = o.currency ?? "INR";
  const data: HomeResponse = {
    ...FIXTURE_HOME,
    outcome: { kind, label: kind, optimizeFor: "count" },
    efficiency: { ...FIXTURE_HOME.efficiency, metric: "cost_per_outcome", you: o.eff === undefined ? { absent: "no_cost" } : fig(o.eff) },
    kpis: [
      { key: "outcomes", label: "x", figure: o.count === undefined ? { absent: "no_reading" } : fig(o.count) },
      { key: "spend", label: "Spend", figure: fig(o.spend ?? 0) },
      { key: "cost_per_outcome", label: "Cost", figure: o.eff === undefined ? { absent: "no_cost" } : fig(o.eff) },
    ],
    salesFromAds: kind === "sales" ? { value: money(32_000, currency), orders: fig(40), change: fig(0.1), basis: "b" } : undefined,
    pacing: { spentThisMonth: money(o.spend ?? 0, currency), monthlyCeiling: money(50_000, currency), daysLeft: 9, ...(o.limits ? { limits: o.limits } : {}) },
    goals: { items: [{ goalId: "g", label: "Main goal", kind, status: "active", share: 1, monthlyBudget: money(50_000, currency), target: { kind: "cost_per_outcome", value: 100 }, soFar: o.count === undefined ? { absent: "x" } : fig(o.count), primary: true }], monthSoFar: fig(o.count ?? 0) },
    feed: o.feed ?? [{ at: "2026-12-10T00:00:00Z", kind: "check", title: "Checked all channels." }],
    ...(o.doNext ? { doNext: o.doNext } : {}),
  };
  return { data, preview: false } as HomeScreenData;
}

const body = (r: HomeScreenData) => html(<HomeBody result={r} compareVs="vs the period before" windowWords="last 28 days" />);

describe("HomeBody per goal kind", () => {
  it("orders: sales, spend, return, cost per order, with the goal chip", () => {
    const out = body(home("sales", { count: 40, spend: 8000, eff: 200 }));
    for (const l of ["Sales from ads", "Ad spend", "Return", "Cost per order"]) expect(out).toContain(l);
    expect(out).toContain("Main goal");
  });
  it("leads: leads, spend, cost per lead, leads accepted (not reported)", () => {
    const out = body(home("leads", { count: 12, spend: 6000, eff: 500 }));
    for (const l of ["Leads", "Ad spend", "Cost per lead", "Leads accepted"]) expect(out).toContain(l);
    expect(out).toContain("Not reported yet: Peakhour does not know which leads you accepted.");
  });
  it("awareness: reach is not stored, so the tiles say not reported and show no zero", () => {
    const out = body(home("awareness", { spend: 9000 }));
    for (const l of ["People reached", "Cost per 1,000 reached", "Seen 3+ times"]) expect(out).toContain(l);
    expect(out).toContain("Not reported: your ad channels do not give Peakhour a count of people reached.");
    expect(out).toContain("reach not reported");
    expect(out).not.toMatch(/data-slot="tile-na"[^>]*>0</);
  });
  it("traffic: visits, spend, cost per visit, stayed and read", () => {
    const out = body(home("traffic", { count: 900, spend: 4500, eff: 5 }));
    for (const l of ["Visits", "Ad spend", "Cost per visit", "Stayed and read"]) expect(out).toContain(l);
  });
  it("the currency is the business's own, never a fixed one", () => {
    const gbp = body(home("sales", { count: 40, spend: 8000, eff: 200, currency: "GBP" }));
    expect(gbp).toContain("£");
    expect(gbp).not.toContain("₹");
  });
});

describe("HomeBody: a new business", () => {
  const fresh = (type: HomeLimits["businessType"]["value"], withProposal: boolean) =>
    home("sales", { count: 0, spend: 0, feed: [], limits: limits({ committedDaily: money(0), businessType: { value: type, basis: ["why"], default: true }, ...(withProposal ? { ceilingProposal: { amount: money(30_000), basis: ["8% of the last 90 days of sales"], proposedAt: "2026-12-18T00:00:00Z" } } : {}) }) });
  it("hides the tiles and the spend chart, shows the starting plan for its type, the question and the proposed ceiling", () => {
    const out = body(fresh("store", true));
    expect(out).toContain("Nothing is running yet");
    expect(out).toContain("For an online store");
    expect(out).toContain("What do you want more of?");
    expect(out).toContain("₹30,000");
    expect(out).toContain("Use this ceiling");
    expect(out).not.toContain('data-slot="spend-ceiling"');
    expect(out).not.toContain("Cost per order");
  });
  it.each([
    ["service_b2b", "For a business-to-business service"],
    ["local", "For a local business"],
    ["app", "For an app"],
    ["other", "For your business"],
  ] as const)("the %s starting plan", (type, words) => {
    expect(body(fresh(type, false))).toContain(words);
  });
  it("the picked answer goes to the first-run wizard as ?want=", () => {
    expect(wantMoreOfKind("sales")).toBe("orders");
    expect(wantMoreOfKind("bookings")).toBe("leads");
    expect(wantMoreOfKind("traffic")).toBe("visits");
    expect(wantMoreParam("visits")).toBe("visits");
    expect(wantMoreParam(["leads", "x"])).toBe("leads");
    expect(wantMoreParam("sales")).toBeUndefined();
    expect(startPlanHref("sales")).toBe("/dashboard/growth/start?want=orders");
    expect(startPlanHref("awareness")).toBe("/dashboard/growth/start?want=awareness");
  });
  it("with no ceiling suggested yet it says why instead of a figure", () => {
    expect(body(fresh("local", false))).toContain("No ceiling is suggested yet");
  });
  it("a ceiling button is off, with the reason, for someone who cannot spend", () => {
    h.canSpend = false;
    expect(body(fresh("store", true))).toMatch(/<button[^>]*disabled=""[^>]*>Use this ceiling|<button[^>]*title="Only an owner or admin can change the ceiling."[^>]*disabled/);
    h.canSpend = true;
  });
  it("the ceiling button stays off while the role is unknown", () => {
    h.canSpend = undefined as unknown as boolean;
    expect(body(fresh("store", true))).toMatch(/<button[^>]*disabled=""[^>]*>Use this ceiling|<button[^>]*title="Only an owner[^>]*disabled/);
    h.canSpend = true;
  });
});

describe("SpendCard", () => {
  const pacing = (l?: HomeLimits) => home("sales", { count: 40, spend: 10_500, limits: l }).data.pacing;
  it("shows the planned ceiling at 90%, the daily cap and its source, the outside spend, the estimate and what is not counted", () => {
    const p = pacing(limits());
    const out = html(<SpendCard pace={spendPace(p)} pacing={p} />);
    expect(out).toContain("Planned ceiling");
    expect(out).toContain("₹45,000");
    expect(out).toContain("90% of ₹50,000");
    expect(out).toContain("Daily cap");
    expect(out).toContain("Peakhour&#x27;s starting rule");
    expect(out).toContain("5% of the ceiling a day");
    expect(out).toContain("Spent outside Peakhour");
    expect(out).toContain("₹1,500");
    expect(out).toContain("Estimated");
    expect(out).toContain("Not counted");
    expect(out).toContain("LinkedIn: Peakhour cannot read this account&#x27;s spend yet");
  });
  it("outside spend that cannot be read says so, not 0", () => {
    const p = pacing(limits({ spend: { ...limits().spend, outside: { absent: "no_channel_account_read" }, notCounted: [] } }));
    const out = html(<SpendCard pace={spendPace(p)} pacing={p} />);
    expect(out).toContain("Not counted: no channel account read");
    expect(out).not.toContain('data-testid="not-counted"');
  });
  it("an older api with no limits keeps the plain card", () => {
    const p = pacing(undefined);
    const out = html(<SpendCard pace={spendPace(p)} pacing={p} />);
    expect(out).toContain("spent");
    expect(out).not.toContain("Planned ceiling");
  });
  it("no ceiling at all says why, with no meter", () => {
    const p = { ...pacing(undefined), monthlyCeiling: { absent: "no_growth_plan" } };
    expect(html(<SpendCard pace={spendPace(p)} pacing={p} />)).toContain("Not available: no growth plan");
  });
  it("a proposed ceiling is offered, with its reasons, and never applied by itself", () => {
    const p = pacing(limits({ ceilingProposal: { amount: money(60_000), basis: ["Margin allows it."], proposedAt: "x" } }));
    const out = html(<SpendCard pace={spendPace(p)} pacing={p} onConfirmCeiling={() => {}} canConfirm />);
    expect(out).toContain("₹60,000");
    expect(out).toContain("Margin allows it.");
    expect(out).toContain("Use this ceiling");
  });
});

describe("TrackingCard states", () => {
  const ok: TrackingSummary = {
    window: "28d",
    attribution: { available: true, windowDays: 28, total: 100, decided: 90, credited: 60, notPlaced: 30, waiting: 0, creditedByChannel: [], reasons: [], byUtm: 8, multiChannel: 5, latestWins: [{ channel: "google_ads", latestWinsReady: false }] },
    eventsLast24h: { available: false, reason: "x" },
    clickCapture: { available: false, reason: "x" },
    tags: { available: false, reason: "x" },
  };
  it("loading", () => expect(html(<TrackingCard summary={undefined} status="loading" />)).toContain("aria-busy"));
  it("error, with Try again", () => {
    const out = html(<TrackingCard summary={undefined} status="error" onRetry={() => {}} />);
    expect(out).toContain("Couldn&#x27;t load how orders from ads are counted");
    expect(out).toContain("Try again");
  });
  it("loaded: the counts, the utm line, two channels and the channel with no click time", () => {
    const out = html(<TrackingCard summary={ok} status="ok" />);
    expect(out).toContain("How orders from ads are counted");
    expect(out).toContain("60 of 100 orders credited to ads");
    expect(out).toContain("8 orders credited from a paid link tag");
    expect(out).toContain("Not available from: Google");
  });
  it("unavailable: the api's reason", () => {
    expect(html(<TrackingCard summary={{ ...ok, attribution: { available: false, reason: "no store" } }} status="ok" />)).toContain("Not available: no store");
  });
});

describe("RulesCard states", () => {
  const goal = (o: Partial<GoalRules> = {}): GoalRules => ({
    goalId: "g1",
    label: "Leads",
    primary: true,
    goalKind: "leads",
    pause: { minSpend: { value: 450, basis: ["3 times your cost per lead"], default: false }, lookbackDays: { value: 14, basis: ["few leads"], default: false }, tolerance: { value: 2, basis: [], default: true }, daysToMinSpend: 4, basedOn: { campaignCount: 2, slowest: { name: "Brochure form", resultsPerDay: 0.5 } } },
    test: { minDays: { value: 7, basis: [], default: true }, minResultsPerArm: { value: 20, basis: [], default: true }, measure: { value: "clicks", basis: ["about 3 results expected"], default: false }, nearerMeasure: true, daysToEnough: null },
    ...o,
  });
  const rules = (goals: GoalRules[]): HomeRulesResponse => ({ currency: "GBP", level: 2, goals });
  it("loading", () => expect(html(<RulesCard rules={undefined} status="loading" />)).toContain("aria-busy"));
  it("error", () => expect(html(<RulesCard rules={undefined} status="error" onRetry={() => {}} />)).toContain("Try again"));
  it("loaded: each rule with its figure, its basis, a starting-rule flag where it is a default, and which campaigns it rests on", () => {
    const out = html(<RulesCard rules={rules([goal()])} status="ok" />);
    expect(out).toContain("The rules behind each automatic action");
    expect(out).toContain("£450");
    expect(out).toContain("14 days");
    expect(out).toContain("3 times your cost per lead");
    expect(out).toContain("Starting rule");
    expect(out).toContain("cost per click");
    expect(out).toContain("Based on 2 running campaigns; the figures are those of the slowest, Brochure form");
    // one goal: no goal heading
    expect(out).not.toContain("Main goal");
  });
  it("several goals: one block per goal, each with its own figures, the main goal marked", () => {
    const out = html(<RulesCard rules={rules([goal(), goal({ goalId: "g2", label: "Sales", primary: false, goalKind: "sales" })])} status="ok" />);
    expect(out.match(/data-testid="goal-rules"/g)).toHaveLength(2);
    expect(out).toContain("Main goal");
    expect(out.indexOf("Leads")).toBeLessThan(out.indexOf("Sales"));
  });
  it("a goal with nothing to judge says why (level 0, return, awareness, none running)", () => {
    expect(html(<RulesCard rules={rules([goal({ pause: { absent: "Peakhour is set to watch only, so it proposes nothing." } })])} status="ok" />)).toContain("Not set for this goal: Peakhour is set to watch only");
  });
});

describe("Do next", () => {
  const item = (id: string): DoNextItem => ({ id, kind: "approval", title: `Title ${id}`, why: `Why ${id}.`, valueAtStake: { amount: 500, currency: "INR", basis: "last 28 days" }, deadline: null, target: { type: "decision", id }, score: 5 });
  it("loading, error and empty states", () => {
    expect(html(<DoNextCard rows={[]} status="loading" />)).toContain("aria-busy");
    expect(html(<DoNextCard rows={[]} status="error" onRetry={() => {}} />)).toContain("Try again");
    const empty = html(<DoNextCard rows={[]} status="ok" />);
    expect(empty).toContain("Do next");
    expect(empty).toContain("Nothing to do next");
  });
  it("rows keep the api's order, each with its why and one action", () => {
    const out = html(<DoNextCard rows={doNextRows([item("a"), item("b")])} status="ok" />);
    expect(out.indexOf("Title a")).toBeLessThan(out.indexOf("Title b"));
    expect(out).toContain("Why a.");
    expect(out).toContain("About ₹500 at stake");
    expect(out).toContain('href="/dashboard/growth/decisions?item=a"');
  });
  it("GrowthDoNext shows the home's doNext once the home has loaded", () => {
    h.decisions.data = undefined;
    const out = html(<GrowthDoNext doNext={[item("z")]} homeStatus="ok" />);
    expect(out).toContain("Title z");
  });
  it("GrowthDoNext falls back to the open decisions when the home failed, so a waiting decision is never hidden", () => {
    h.decisions.data = { data: { decisions: [{ id: "d9", title: "Move budget", summary: "Move 500 a week.", status: "proposed", needsPerson: true }] } };
    const out = html(<GrowthDoNext doNext={undefined} homeStatus="error" />);
    expect(out).toContain("Move budget");
    expect(out).toContain("Do next");
    h.decisions.data = undefined;
  });
  it("★the Do next line counts the open queue, the set its rows are made from, whatever a tab count says", () => {
    h.counts.data = { data: { open: 3, done: 1, blocked: 0, waiting: 1 } };
    h.decisions.data = undefined;
    const out = html(<GrowthDoNext doNext={[item("z")]} homeStatus="ok" />);
    expect(out).toContain("3 decisions");
    expect(out).not.toContain("1 decision ");
    h.counts.data = undefined;
  });
  it("a Growth fix (a reconnect, a customer list that did not refresh) is listed after the ranked items", () => {
    h.needs = { byPillar: { growth: [{ id: "fx", kind: "fix", title: "Customer list did not refresh", href: "/dashboard/growth/campaigns/audiences", verb: "Fix" }] } };
    const out = html(<GrowthDoNext doNext={[item("z")]} homeStatus="ok" />);
    expect(out.indexOf("Title z")).toBeLessThan(out.indexOf("Customer list did not refresh"));
    h.needs = { byPillar: { growth: [] } };
  });
  it("a fix the api already lists is not shown twice (same id, or same link)", () => {
    const fix: DoNextItem = { ...item("trk"), kind: "fix", title: "Tracking is not set", target: { type: "tracking" } };
    h.needs = { byPillar: { growth: [{ id: "x1", kind: "fix", title: "Fix tracking again", href: doNextRows([fix])[0]!.href, verb: "Fix" }, { id: "trk", kind: "fix", title: "Same id", href: "/other", verb: "Fix" }] } };
    const out = html(<GrowthDoNext doNext={[fix]} homeStatus="ok" />);
    expect(out).toContain("Tracking is not set");
    expect(out).not.toContain("Fix tracking again");
    expect(out).not.toContain("Same id");
    h.needs = { byPillar: { growth: [] } };
  });
  it("never more than five rows: the api's five are kept and extra fixes are dropped", () => {
    h.needs = { byPillar: { growth: [{ id: "fx", kind: "fix", title: "Extra fix", href: "/dashboard/x", verb: "Fix" }] } };
    const out = html(<GrowthDoNext doNext={["a", "b", "c", "d", "e"].map(item)} homeStatus="ok" />);
    expect(out).toContain("Title e");
    expect(out).not.toContain("Extra fix");
    expect(mergeDoNext(doNextRows(["a", "b", "c"].map(item)), [1, 2, 3, 4].map((i) => ({ id: `f${i}`, title: `F${i}`, href: `/f${i}`, verb: "Fix" }))).length).toBe(5);
    h.needs = { byPillar: { growth: [] } };
  });
  it("with the home loaded it does not read the open decisions", () => {
    h.decisions.data = { data: { decisions: [{ id: "d9", title: "Only in the queue", summary: "x", status: "proposed", needsPerson: true }] } };
    expect(html(<GrowthDoNext doNext={[item("z")]} homeStatus="ok" />)).not.toContain("Only in the queue");
    h.decisions.data = undefined;
  });
});

describe("What Peakhour did", () => {
  const feed = [
    { at: "2026-12-10T10:00:00Z", kind: "pause" as const, title: "Paused a slow ad.", detail: "Cost 2 times the goal.", decisionId: "d-alone", ranMode: "alone" as const },
    { at: "2026-12-09T10:00:00Z", kind: "budget" as const, title: "Raised Meta by 500.", decisionId: "d-asked", ranMode: "approved" as const },
    { at: "2026-12-08T10:00:00Z", kind: "change" as const, title: "Changed a target.", decisionId: "d-held", ranMode: "waiting" as const },
    { at: "2026-12-07T10:00:00Z", kind: "change" as const, title: "Changed a bid.", decisionId: "d-unsure" },
    { at: "2026-12-06T10:00:00Z", kind: "check" as const, title: "Checked all channels." },
  ];
  it("says what the api says about each row (alone, approved, waiting), nothing for a row it is unsure of, and the autonomy level", () => {
    h.rules.data = { preview: false, data: { mandate: { autonomy: { level: 2 } } } };
    const out = body(home("sales", { count: 5, spend: 100, eff: 20, feed }));
    expect(out.match(/Ran on its own/g)).toHaveLength(1);
    expect(out.match(/You approved it/g)).toHaveLength(1);
    expect(out.match(/Waiting for you/g)).toHaveLength(1);
    expect(out).toContain("Acts, then tells you");
    h.rules.data = undefined;
  });
  it("with no feed it says nothing changed", () => {
    expect(body(home("sales", { count: 5, spend: 100, eff: 20, feed: [] }))).toContain("Peakhour has not changed anything in this window.");
  });
});

describe("header and Get started", () => {
  it("the button shows only while steps are left", () => {
    expect(html(<GetStartedButton left={2} />)).toContain("Get started · 2 steps left");
    expect(html(<GetStartedButton left={1} />)).toContain("Get started · 1 step left");
    expect(html(<GetStartedButton left={0} />)).toBe("");
    expect(html(<GetStartedButton left={undefined} />)).toBe("");
  });
  it("the steps page: loading, some left, all done", () => {
    expect(html(<SetupStepsView steps={undefined} />)).toContain("aria-busy");
    const steps = [
      { id: "ad_account" as const, label: "Connect an ad account", done: true, href: "/a" },
      { id: "plan" as const, label: "Start your plan", done: false, href: "/dashboard/growth/start" },
    ];
    const some = html(<SetupStepsView steps={steps} />);
    expect(some).toContain("1 step left before Growth runs properly.");
    expect(some).toContain("Do this");
    const done = html(<SetupStepsView steps={steps.map((s) => ({ ...s, done: true }))} />);
    expect(done).toContain("Everything is set up.");
    expect(done).not.toContain("Do this");
  });
  it("the goal strip is empty when there are no goals", () => {
    expect(html(<GoalStrip home={{ ...home("sales").data, goals: { items: [], monthSoFar: { absent: "x" } } }} />)).toBe("");
  });
  it("the new-business card on its own", () => {
    expect(html(<NewBusinessCard pacing={home("sales", { limits: limits() }).data.pacing} />)).toContain("What do you want more of?");
  });
});
