import { describe, expect, it } from "vitest";
import type { HomeResponse } from "@/lib/api/growth-v2";
import { type PlanResult, channelWords, planResultOf, resultHeader, campaignCells, campaignsCsv, filterCampaigns, goalsIn, isRunning, planDraftRows, statusGroup, statusTone, growthWindow, homeTiles, moneyCurrency, spendByPlatform, spendCommitment, spendConfirmLabel, spendPace, statusWord, totalCells, windowRangeWords, type CampaignRow } from "./growth-console";

const pacing = (spent: number, ceiling: number, daysInMonth = 30, daysLeft = 20) =>
  ({
    spentThisMonth: { value: spent, currency: "INR" },
    monthlyCeiling: { value: ceiling, currency: "INR" },
    daysLeft,
    series: { daysInMonth },
  }) as unknown as HomeResponse["pacing"];

describe("growthWindow: the api reads 7d, 30d, 90d and Custom", () => {
  it("follows every preset exactly", () => {
    expect(growthWindow({ window: "7d" })).toEqual({ key: "7d", follows: true, words: "last 7 days" });
    expect(growthWindow({ window: "30d" })).toEqual({ key: "30d", follows: true, words: "last 30 days" });
    expect(growthWindow({ window: "90d" })).toEqual({ key: "90d", follows: true, words: "last 90 days" });
  });
  it("Custom carries its two days to the api, and says them", () => {
    expect(growthWindow({ window: "custom", from: "2026-10-01", to: "2026-10-09" })).toEqual({
      key: "custom",
      follows: true,
      words: "1–9 Oct",
      range: { from: "2026-10-01", to: "2026-10-09" },
    });
  });
  it("a Custom window with no days reads the default 30 days, never an open range", () => {
    expect(growthWindow({ window: "custom" })).toEqual({ key: "30d", follows: true, words: "last 30 days" });
  });
});

describe("homeTiles: Sales from ads is the credited orders' value, never return x spend", () => {
  const home = (over: Record<string, unknown> = {}) =>
    ({
      outcome: { kind: "leads", label: "leads", optimizeFor: "count" },
      efficiency: { metric: "roas", you: { value: 4 } },
      kpis: [
        { key: "outcomes", label: "Leads", figure: { value: 10 }, change: { value: 0.1 } },
        { key: "roas", label: "Return", figure: { value: 4 }, change: { value: 0 } },
        { key: "spend", label: "Ad spend", figure: { value: 1000 }, change: { value: 0 } },
      ],
      pacing: { spentThisMonth: { value: 1, currency: "INR" }, monthlyCeiling: { value: 1, currency: "INR" }, daysLeft: 1 },
      ...over,
    }) as unknown as HomeResponse;
  const sales = (h: HomeResponse) => homeTiles(h, "vs the period before", "last 7 days")[0]!;

  it("shows the api's figure, with the orders behind it and the change", () => {
    const t = sales(home({ salesFromAds: { value: { value: 6000, currency: "INR" }, orders: { value: 3 }, change: { value: 0.5 }, basis: "b" } }));
    expect(t.value).toMatch(/6,000/);
    expect(t.source).toBe("3 orders credited to ads · last 7 days");
    expect(t.delta).toMatchObject({ value: "50%", tone: "good" });
  });
  it("does not work it out from return x spend: with no figure from the api the tile says why", () => {
    const t = sales(home({ salesFromAds: { value: { absent: "no_ad_spend_in_window" }, orders: { absent: "no_ad_spend_in_window" }, change: { absent: "x" }, basis: "b" } }));
    expect(t.value).toBeUndefined();
    expect(t.na).toBe("No ad spend in window");
    expect(sales(home()).na).toBe("Not available yet"); // an api with no field at all: not 4 x 1000
  });
  it("a real zero stays a zero", () => {
    const t = sales(home({ salesFromAds: { value: { value: 0, currency: "INR" }, orders: { value: 0 }, change: { absent: "prior_period_was_zero" }, basis: "b" } }));
    expect(t.value).toMatch(/0/);
    expect(t.na).toBeUndefined();
  });
});

describe("spendByPlatform: two currencies are never added", () => {
  const row = (platform: string, spend: number, currency: string) => ({ platform, state: "healthy", spend: { value: spend, currency }, outcomes: { absent: "no_growth_plan" }, efficiency: { absent: "no_growth_plan" } });
  it("shares are within a currency", () => {
    const rows = spendByPlatform({ health: [row("meta", 300, "INR"), row("google_ads", 100, "INR"), row("x", 50, "USD")] } as never);
    expect(rows.map((r) => [r.platform, r.share])).toEqual([["meta", 0.75], ["google_ads", 0.25], ["x", 1]]);
  });
});

const camp = (over: Record<string, unknown>) => ({ id: "1", platform: "meta", name: "A", status: "active", dailyBudget: { value: 1, currency: "INR" }, spend: { value: 10, currency: "INR" }, outcomes: { absent: "x" }, efficiency: { absent: "x" }, ...over }) as unknown as CampaignRow;

describe("campaignsCsv writes the table's columns, each in its own unit", () => {
  it("an order campaign has sales, orders, return and cost per order; a lead campaign has leads and cost per lead and no sales", () => {
    const csv = campaignsCsv([
      camp({ goal: { key: "orders", label: "More orders" }, sales: { value: 500, currency: "INR" }, orders: { value: 4 }, roas: { value: 50 }, costPerOrder: { value: 2.5 } }),
      camp({ name: "Form", goal: { key: "leads", label: "More leads" }, sales: { absent: "goal_is_leads" }, leads: { value: 6 }, costPerLead: { value: 917 } }),
      camp({ name: "Shared", sales: { absent: "channel_runs_several_campaigns" }, orders: { absent: "channel_runs_several_campaigns" } }),
    ]).split("\n");
    expect(csv[0]).toBe('"Campaign","Channel","Goal","Status","Currency","Ad spend","Daily budget","Sales","Orders","Leads","Return","Cost per result","Cost per result unit"');
    expect(csv[1]).toBe('"A","Instagram and Facebook","More orders","Running","INR",10,1,500,4,,50,2.5,"order"');
    expect(csv[2]).toBe('"Form","Instagram and Facebook","More leads","Running","INR",10,1,,,6,,917,"lead"');
    expect(csv[3]).toBe('"Shared","Instagram and Facebook","","Running","INR",10,1,,,,,,"order"');
  });
});

describe("campaignsCsv follows the plan's outcome like the table does", () => {
  it("a plan counting bookings saves bookings and cost per booking, with the daily budget, and no budget for a campaign not managed here", () => {
    const plan = { kind: "bookings", metric: "cost_per_outcome" } as unknown as PlanResult;
    const csv = campaignsCsv([
      camp({ sales: { absent: "x" }, outcomes: { value: 7 }, efficiency: { value: 120 }, orders: { value: 99 }, costPerOrder: { value: 1 } }),
      camp({ name: "Old", status: "completed", managed: false, dailyBudget: { absent: "not_managed" }, outcomes: { value: 2 }, efficiency: { value: 50 } }),
    ], "INR", plan).split("\n");
    expect(csv[0]).toBe('"Campaign","Channel","Goal","Status","Currency","Ad spend","Daily budget","Sales","Bookings","Leads","Return","Cost per result","Cost per result unit"');
    expect(csv[1]).toMatch(/^"A","Instagram and Facebook","","Running","INR",10,1,,7,,,120,"booking"$/);
    expect(csv[2]).toMatch(/^"Old",.*,"INR",10,,,2,,,50,"booking"$/);
    // a sales plan still saves orders
    expect(campaignsCsv([camp({ orders: { value: 3 }, costPerOrder: { value: 4 } })], "INR", { kind: "sales", metric: "cost_per_outcome" } as unknown as PlanResult).split("\n")[1]).toMatch(/,3,,,4,"order"$/);
  });
});

describe("a plan judged on return has no cost per result", () => {
  it("★the cost cell and the CSV cost and unit are empty, not a multiple under a cost heading", () => {
    const plan = { kind: "bookings", metric: "roas" } as unknown as PlanResult;
    const row = camp({ outcomes: { value: 7 }, efficiency: { value: 3.2 } });
    expect(campaignCells(row, "INR", plan).cost).toMatchObject({ text: "–" });
    expect(campaignCells(row, "INR", plan).cost.why).toContain("judged on return");
    const cells = campaignsCsv([row], "INR", plan).split("\n")[1]!.split(",");
    expect(cells.slice(-2)).toEqual(["", '""']);
  });
  it("the absent reasons speak plainly: one sentence per goal, the leads window, a budget Peakhour does not run", () => {
    const words: Record<string, string> = { goal_is_visits: "visits to your site", goal_is_awareness: "getting to know you", goal_is_engagement: "engagement", goal_is_installs: "app installs", no_leads_held_this_week: "No leads", not_managed: "does not run", unreadable: "could not be read" };
    for (const [reason, word] of Object.entries(words)) {
      const k = campaignCells(camp({ sales: { absent: reason }, orders: { absent: reason }, roas: { absent: reason }, costPerOrder: { absent: reason } }), "INR");
      expect(k.sales.why, reason).toContain(word);
    }
  });
});

describe("campaignCells: one unit per column, a lead is never a sale", () => {
  it("an order campaign", () => {
    const k = campaignCells(camp({ sales: { value: 68400, currency: "INR" }, orders: { value: 41 }, roas: { value: 3.7 }, costPerOrder: { value: 451 } }), "INR");
    expect([k.sales.text, k.orders.text, k.ret.text, k.cost.text]).toEqual(["₹68,400", "41", "3.7×", "₹451 / order"]);
  });
  it("a lead campaign shows leads and cost per lead, never a return or a sales figure", () => {
    const k = campaignCells(camp({ goal: { key: "leads", label: "More leads" }, sales: { absent: "goal_is_leads" }, leads: { value: 6 }, costPerLead: { value: 917 } }), "INR");
    expect([k.sales.text, k.orders.text, k.ret.text, k.cost.text]).toEqual(["leads, not sales", "6 leads", "n/a", "₹917 / lead"]);
    expect(campaignCells(camp({ goal: { key: "leads", label: "More leads" }, leads: { value: 1 }, costPerLead: { value: 5 } }), "INR").orders.text).toBe("1 lead");
  });
  it("a figure the api could not give is a dash with its reason, never a 0", () => {
    const k = campaignCells(camp({ sales: { absent: "channel_runs_several_campaigns" }, orders: { absent: "channel_runs_several_campaigns" }, roas: { absent: "channel_runs_several_campaigns" }, costPerOrder: { absent: "channel_runs_several_campaigns" } }), "INR");
    expect(k.sales).toEqual({ text: "–", why: "Orders are credited to the channel, not to one campaign, and this channel runs several." });
    expect([k.orders.text, k.ret.text, k.cost.text]).toEqual(["–", "–", "–"]);
    const lead = campaignCells(camp({ goal: { key: "leads", label: "More leads" }, leads: { absent: "leads_not_measured" }, costPerLead: { absent: "leads_not_measured" } }), "INR");
    expect(lead.orders).toEqual({ text: "–", why: "This channel does not report leads for this campaign." });
  });
  it("a cost is in the campaign's own spend currency before the plan's", () => {
    const k = campaignCells(camp({ spend: { value: 10, currency: "USD" }, orders: { value: 1 }, costPerOrder: { value: 10 } }), "INR");
    expect(k.cost.text).toBe("$10 / order");
  });
  it("a campaign figure absent without the new fields (an older api) is a dash, not a crash", () => {
    const k = campaignCells(camp({}), "INR");
    expect([k.sales.text, k.orders.text, k.ret.text, k.cost.text]).toEqual(["–", "–", "–", "–"]);
  });
});

describe("totalCells and the window words", () => {
  it("the whole business, in the plan's currency", () => {
    const t = totalCells({ totals: { spend: { value: 58000, currency: "INR" }, sales: { value: 192400, currency: "INR" }, orders: { value: 118 }, roas: { value: 3.3 }, costPerOrder: { value: 492 }, outcomes: { value: 1 }, efficiency: { value: 1 } } } as never, "INR");
    expect([t.spend.text, t.sales.text, t.orders.text, t.ret.text, t.cost.text]).toEqual(["₹58,000", "₹1,92,400", "118", "3.3×", "₹492 / order"]);
  });
  it("a plan that counts bookings: the Total row and each campaign show bookings and cost per booking, in the plan's metric", () => {
    const data = { outcome: { kind: "bookings" }, efficiency: { metric: "cost_per_outcome" }, totals: { spend: { value: 58000, currency: "INR" }, outcomes: { value: 41 }, efficiency: { value: 1414.6 }, orders: { value: 118 }, costPerOrder: { value: 492 }, roas: { value: 3.3 }, sales: { value: 192400, currency: "INR" } } } as never;
    const t = totalCells(data, "INR");
    expect([t.orders.text, t.cost.text]).toEqual(["41", "₹1,415 / booking"]);
    expect(resultHeader(data)).toBe("Bookings");
    const plan = planResultOf(data);
    const k = campaignCells(camp({ outcomes: { value: 7 }, efficiency: { value: 900 }, orders: { value: 99 }, costPerOrder: { value: 1 } }), "INR", plan);
    expect([k.orders.text, k.cost.text]).toEqual(["7", "₹900 / booking"]);
    // a return plan shows the multiple, a sales plan keeps orders
    expect(campaignCells(camp({ outcomes: { value: 7 }, efficiency: { value: 2.5 } }), "INR", { kind: "bookings", metric: "roas" }).cost.text).toBe("–"); // ★a plan judged on return has no cost per result
    expect(resultHeader({ outcome: { kind: "sales" }, efficiency: { metric: "cost_per_outcome" } } as never)).toBe("Orders");
  });
  it("the window ends the day before the api's exclusive end", () => {
    expect(windowRangeWords("2026-11-03", "2026-12-01")).toBe("3–30 Nov");
    expect(windowRangeWords("2026-10-28", "2026-11-04")).toBe("28 Oct – 3 Nov");
    // across a year end both years are named
    expect(windowRangeWords("2025-12-20", "2026-01-06")).toBe("20 Dec 2025 – 5 Jan 2026");
    expect(windowRangeWords("nonsense", "2026-11-04")).toBe("");
    expect(windowRangeWords("2026-11-03", "nonsense")).toBe("");
    expect(windowRangeWords("2026-11-03", "2026-11-04")).toBe("3 Nov");
  });
});

describe("status groups: whole words, one source for the tone, the Running chip and More filters", () => {
  const g = (x: string) => statusGroup(x);
  it("a problem is never an end or a run: suspended and disabled are not ended, and nothing review is running", () => {
    for (const x of ["suspended", "SUSPENDED", "disabled", "rejected", "failed", "disapproved", "with_issues", "has problem"]) expect(g(x), x).toBe("problem");
    for (const x of ["in_review", "pending_review", "under review", "draft", "Waiting on you"]) expect(g(x), x).toBe("draft");
    expect(g("paused")).toBe("paused");
    expect(g("completed")).toBe("ended");
    expect(g("archived")).toBe("ended");
    for (const x of ["active", "learning", "limited", "over target", "reduced"]) expect(g(x), x).toBe("running");
  });
  it("removed, cancelled, stopped and deleted are ended; an unknown status is Other, never Running", () => {
    for (const x of ["removed", "REMOVED", "canceled", "cancelled", "pending_deletion", "deleted", "stopped"]) expect(g(x), x).toBe("ended");
    for (const x of ["something_new", ""]) expect(g(x), x).toBe("other");
    expect(filterCampaigns([camp({ id: "9", name: "Odd", status: "something_new" })], "running", "")).toEqual([]);
    expect(filterCampaigns([camp({ id: "9", name: "Odd", status: "something_new" })], "all", "", { status: "other" }).map((r) => r.name)).toEqual(["Odd"]);
  });
  it("★a billing status is a problem (it needs the merchant), and expired is an end", () => {
    for (const x of ["PENDING_BILLING_INFO", "pending billing info", "billing_issue"]) expect(g(x), x).toBe("problem");
    for (const x of ["expired", "EXPIRED"]) expect(g(x), x).toBe("ended");
  });
  it("★the live statuses Meta sends run (in_process, preapproved), and a negation is never Running", () => {
    for (const x of ["IN_PROCESS", "PREAPPROVED", "enabled", "ENABLE"]) expect(g(x), x).toBe("running");
    for (const x of ["not delivering", "no delivery", "inactive", "Not running", "not active", "not approved"]) expect(g(x), x).toBe("other");
    expect(g("CAMPAIGN_PAUSED")).toBe("paused");
    expect(g("not disapproved")).toBe("problem");
  });
  it("the Running chip and the Running group are the same set, and a problem has a red tone", () => {
    for (const x of ["active", "learning", "limited", "over target", "paused", "completed", "suspended", "disabled", "in_review", "draft", "rejected", "with_issues", "waiting on you"]) {
      expect(isRunning(x), x).toBe(statusGroup(x) === "running");
    }
    expect(statusTone("suspended")).toBe("crit");
    expect(statusTone("disabled")).toBe("crit");
    expect(statusTone("paused")).toBe("med");
    expect(statusTone("in_review")).toBe("high");
    expect(statusTone("active")).toBe("ok");
  });
});

describe("plans waiting for Start are rows", () => {
  const plan = (over: Record<string, unknown>) => ({ id: "p1", name: "Boost: How we source", status: "draft", brief: { goal: "boost_post", text: "" }, apps: { linkedin: { on: true }, instagram: { on: false }, facebook: { on: false } }, ...over }) as never;
  it("an app key this build does not know is skipped, and a plan with no brief still makes a row", () => {
    const rows = planDraftRows([plan({ apps: { linkedin: { on: true }, brand_new_app: { on: true } } }), plan({ id: "p9", brief: undefined })], "INR");
    expect(rows[0]!.waiting!.channels).toEqual(["linkedin"]);
    expect(rows[1]).toMatchObject({ id: "plan:p9", goal: { key: "orders" } });
  });
  it("the channel chip matches a plan by the apps it would run on, and an account filter leaves it in", () => {
    const rows = planDraftRows([plan({})], "INR");
    expect(filterCampaigns(rows, "linkedin", "").length).toBe(1);
    expect(filterCampaigns(rows, "meta", "").length).toBe(0);
  });
  it("a draft with no channel chosen says so, and search and the CSV use the same words", () => {
    const rows = planDraftRows([plan({ apps: {} })], "INR");
    expect(channelWords(rows[0]!)).toBe("No channel chosen");
    expect(filterCampaigns(rows, "all", "no channel").length).toBe(1);
    expect(campaignsCsv(rows, "INR")).toContain("No channel chosen");
    const two = planDraftRows([plan({ apps: { linkedin: { on: true }, facebook: { on: true } } })], "INR");
    expect(filterCampaigns(two, "all", "linkedin").length).toBe(1);
    expect(campaignsCsv(two, "INR")).toContain("LinkedIn");
  });
  it("a draft or saved-paused plan is a row with no spend and nothing started; a started plan is not (its campaigns are the rows)", () => {
    const rows = planDraftRows([plan({}), plan({ id: "p2", status: "saved_paused" }), plan({ id: "p3", status: "started" }), plan({ id: "p4", status: "start_failed" })], "INR");
    expect(rows.map((r) => r.id)).toEqual(["plan:p1", "plan:p2"]);
    expect(rows[0]).toMatchObject({ platform: "linkedin", status: "waiting on you", spend: { value: 0, currency: "INR" }, goal: { key: "engagement" }, waiting: { href: "/dashboard/growth/campaigns/new/plan?draft=p1", channels: ["linkedin"] } });
    expect(statusWord(rows[0]!)).toBe("Waiting on you");
    const k = campaignCells(rows[0]!, "INR");
    expect([k.sales.text, k.orders.text, k.ret.text, k.cost.text]).toEqual(["not started", "–", "–", "–"]);
  });
});

describe("status words and More filters", () => {
  it("a finished campaign says the day it ended", () => {
    expect(statusWord(camp({ status: "completed", endsOn: "2026-11-30" }))).toBe("Ended 30 Nov");
    expect(statusWord(camp({ status: "completed" }))).toBe("Ended");
    expect(statusWord(camp({ status: "active", endsOn: "2026-11-30" }))).toBe("Running");
  });
  it("status and goal narrow the list together with the chip and the search", () => {
    const rows = [camp({ id: "1", name: "Run", status: "active", goal: { key: "orders", label: "More orders" } }), camp({ id: "2", name: "Rest", status: "paused", goal: { key: "orders", label: "More orders" } }), camp({ id: "3", name: "Form", status: "active", goal: { key: "leads", label: "More leads" } }), camp({ id: "4", name: "Old", status: "completed" })];
    expect(filterCampaigns(rows, "all", "", { status: "paused" }).map((r) => r.name)).toEqual(["Rest"]);
    expect(filterCampaigns(rows, "all", "", { status: "ended" }).map((r) => r.name)).toEqual(["Old"]);
    expect(filterCampaigns(rows, "all", "", { goal: "leads" }).map((r) => r.name)).toEqual(["Form"]);
    expect(filterCampaigns(rows, "running", "", { goal: "orders" }).map((r) => r.name)).toEqual(["Run"]);
    expect(goalsIn(rows).map((g) => g.key)).toEqual(["orders", "leads"]);
  });
});

describe("spendPace", () => {
  it("is undefined when a figure is absent or the ceiling is zero", () => {
    expect(spendPace({ spentThisMonth: { absent: "not_connected" }, monthlyCeiling: { value: 1, currency: "INR" }, daysLeft: 1 } as unknown as HomeResponse["pacing"])).toBeUndefined();
    expect(spendPace(pacing(10, 0))).toBeUndefined();
  });
  it("is on pace, behind, ahead or over", () => {
    expect(spendPace(pacing(3000, 10000))?.status).toBe("on_pace"); // day 10 of 30: on course for 9,000
    expect(spendPace(pacing(500, 10000))?.status).toBe("behind");
    expect(spendPace(pacing(6000, 10000))?.status).toBe("ahead");
    expect(spendPace(pacing(10000, 10000))).toMatchObject({ status: "over", pctCeiling: 100, word: "At the ceiling" });
  });
  it("caps the meter at 100 and reports the month gone", () => {
    expect(spendPace(pacing(12000, 10000))?.pctCeiling).toBe(100);
    expect(spendPace(pacing(3000, 10000))).toMatchObject({ day: 10, pctMonth: 33, projected: 9000 });
  });
});

describe("spendCommitment and its confirm label", () => {
  const create = { op: "create_campaign", to: { dailyBudget: 500, currency: "INR" } };
  it("a new campaign commits its daily budget", () => {
    const c = spendCommitment({ ops: [create] } as never, "USD");
    expect(c).toEqual({ amount: 500, currency: "INR", perDay: true });
    expect(spendConfirmLabel(c)).toMatch(/^Yes, spend .*500.* a day$/);
  });
  it("a budget rise commits the rise; a cut or a pause commits nothing", () => {
    expect(spendCommitment({ ops: [{ op: "set_daily_budget", from: 10, to: 25 }] } as never, "INR")).toMatchObject({ amount: 15 });
    expect(spendCommitment({ ops: [{ op: "set_daily_budget", from: 25, to: 10 }] } as never, "INR")).toBeUndefined();
    expect(spendConfirmLabel(undefined)).toBe("Yes, apply it");
  });
  it("uses the fallback currency when the op names none", () => {
    expect(spendCommitment({ ops: [{ op: "create_campaign", to: { dailyBudget: 5 } }] } as never, "GBP")?.currency).toBe("GBP");
  });
});

describe("filterCampaigns", () => {
  const row = (name: string, platform: CampaignRow["platform"], status: string) => ({ name, platform, status }) as CampaignRow;
  const rows = [row("Spring sale", "meta", "Active"), row("Brand search", "google_ads", "Paused"), row("Winter", "meta", "Paused")];
  it("the Running chip keeps live campaigns", () => {
    expect(filterCampaigns(rows, "running", "").map((r) => r.name)).toEqual(["Spring sale"]);
  });
  it("a channel chip keeps that channel, and search matches the name", () => {
    expect(filterCampaigns(rows, "meta", "").map((r) => r.name)).toEqual(["Spring sale", "Winter"]);
    expect(filterCampaigns(rows, "all", " brand ").map((r) => r.name)).toEqual(["Brand search"]);
  });
});

describe("moneyCurrency", () => {
  it("takes the first money that has one", () => {
    expect(moneyCurrency({ absent: "x" } as never, { value: 1, currency: "INR" })).toBe("INR");
    expect(moneyCurrency(undefined)).toBe("");
  });
});
