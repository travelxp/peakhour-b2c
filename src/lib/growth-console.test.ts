import { describe, expect, it } from "vitest";
import type { HomeResponse } from "@/lib/api/growth-v2";
import { filterCampaigns, growthWindow, moneyCurrency, spendCommitment, spendConfirmLabel, spendPace, type CampaignRow } from "./growth-console";

const pacing = (spent: number, ceiling: number, daysInMonth = 30, daysLeft = 20) =>
  ({
    spentThisMonth: { value: spent, currency: "INR" },
    monthlyCeiling: { value: ceiling, currency: "INR" },
    daysLeft,
    series: { daysInMonth },
  }) as unknown as HomeResponse["pacing"];

describe("growthWindow: the api reads 7d, month and 90d only", () => {
  it("follows 7d and 90d exactly", () => {
    expect(growthWindow({ window: "7d" })).toMatchObject({ key: "7d", follows: true });
    expect(growthWindow({ window: "90d" })).toMatchObject({ key: "90d", follows: true });
  });
  it("28d and Custom read the month, and say so", () => {
    for (const window of ["28d", "custom"] as const) expect(growthWindow({ window })).toEqual({ key: "month", follows: false, words: "this month so far" });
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
