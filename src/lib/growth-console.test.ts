import { describe, expect, it } from "vitest";
import type { HomeResponse } from "@/lib/api/growth-v2";
import { campaignsCsv, filterCampaigns, growthWindow, homeTiles, moneyCurrency, spendByPlatform, spendCommitment, spendConfirmLabel, spendPace, type CampaignRow } from "./growth-console";

const pacing = (spent: number, ceiling: number, daysInMonth = 30, daysLeft = 20) =>
  ({
    spentThisMonth: { value: spent, currency: "INR" },
    monthlyCeiling: { value: ceiling, currency: "INR" },
    daysLeft,
    series: { daysInMonth },
  }) as unknown as HomeResponse["pacing"];

describe("growthWindow: the api reads 7d, 28d, 90d and Custom", () => {
  it("follows every preset exactly", () => {
    expect(growthWindow({ window: "7d" })).toEqual({ key: "7d", follows: true, words: "last 7 days" });
    expect(growthWindow({ window: "28d" })).toEqual({ key: "28d", follows: true, words: "last 28 days" });
    expect(growthWindow({ window: "90d" })).toEqual({ key: "90d", follows: true, words: "last 90 days" });
  });
  it("Custom carries its two days to the api, and says them", () => {
    expect(growthWindow({ window: "custom", from: "2026-10-01", to: "2026-10-09" })).toEqual({
      key: "custom",
      follows: true,
      words: "2026-10-01 to 2026-10-09",
      range: { from: "2026-10-01", to: "2026-10-09" },
    });
  });
  it("a Custom window with no days reads the default 28 days, never an open range", () => {
    expect(growthWindow({ window: "custom" })).toEqual({ key: "28d", follows: true, words: "last 28 days" });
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

describe("campaignsCsv carries the campaign's sales", () => {
  it("writes the Sales column, empty when absent", () => {
    const c = (sales: unknown) => ({ id: "1", platform: "meta", name: "A", status: "active", dailyBudget: { value: 1, currency: "INR" }, spend: { value: 10, currency: "INR" }, outcomes: { absent: "x" }, efficiency: { absent: "x" }, sales }) as unknown as CampaignRow;
    const csv = campaignsCsv([c({ value: 500, currency: "INR" }), c({ absent: "channel_runs_several_campaigns" })], "roas").split("\n");
    expect(csv[0]).toBe("Campaign,Channel,Status,Daily budget,Ad spend,Currency,Sales,Results,Return");
    expect(csv[1]).toContain(",INR,500,");
    expect(csv[2]).toContain(",INR,,");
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
