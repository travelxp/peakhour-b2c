import { describe, expect, it } from "vitest";
import { adSetBody, adSetCurrent, adSetEditProblem, adSetFields, adSetsBudgetWords, reviewAdSets } from "./meta-adset-edit";

const set = (id: string, over: Record<string, unknown> = {}) => ({ id, name: `Set ${id}`, status: "active", dailyBudget: 500, startDate: "2026-12-01", endDate: "2026-12-31", countries: ["GB"], ageMin: 25, ageMax: 54, finerGeo: false, outside: false, ...over }) as never;
const money = (n: number) => `₹${n}`;

describe("ad set edits", () => {
  it("★the save body names the ad set's own budget keys, never the campaign's", () => {
    const cur = adSetCurrent(set("1"));
    expect(adSetBody({ dailyBudget: 800, ageMin: 30 }, cur)).toEqual([{ setting: "adsetDailyBudget", from: 500, to: 800 }, { setting: "ageMin", from: 25, to: 30 }]);
    expect(adSetBody({ dailyBudget: 500 }, cur)).toEqual([]);
    expect(adSetBody({ lifetimeBudget: 10000 }, adSetCurrent(set("1", { dailyBudget: undefined, lifetimeBudget: 9000 })))).toEqual([{ setting: "adsetLifetimeBudget", from: 9000, to: 10000 }]);
  });
  it("edits that cannot be sent are named", () => {
    const cur = adSetCurrent(set("1"));
    expect(adSetEditProblem({ ageMin: 60 }, cur)).toMatch(/youngest age/);
    expect(adSetEditProblem({ endDate: "2026-11-01" }, cur)).toMatch(/end date/);
    expect(adSetEditProblem({ countries: [] }, cur)).toMatch(/at least one country/);
    expect(adSetEditProblem({ countries: ["gb1"] }, cur)).toMatch(/two letters/);
    expect(adSetEditProblem({ ageMin: 30 }, cur)).toBeNull();
  });
  it("an ad set offers its own budget kind, the dates, countries (not for cities or regions) and the ages", () => {
    expect(adSetFields(set("1"))).toEqual(["dailyBudget", "startDate", "endDate", "countries", "ageMin", "ageMax"]);
    expect(adSetFields(set("1", { dailyBudget: undefined, lifetimeBudget: 9000, finerGeo: true }))).toEqual(["lifetimeBudget", "startDate", "endDate", "ageMin", "ageMax"]);
    expect(adSetFields(set("1", { dailyBudget: undefined }))).not.toContain("dailyBudget");
  });
  it("★one review across ad sets: a group per ad set with changes, lines named with their ad set, spend raises and learning added up, the first problem named with its ad set", () => {
    const sets = [set("1"), set("2", { endDate: null }), set("3")];
    const r = reviewAdSets(sets, { "1": { dailyBudget: 700 }, "2": { dailyBudget: 600 }, "3": { ageMin: 30, endDate: "2026-11-01" } }, money, new Date("2026-12-10T00:00:00Z"));
    expect(r.count).toBe(4);
    expect(r.groups.map((g) => g.adSetId)).toEqual(["1", "2", "3"]);
    expect(r.lines).toContain("Ad set Set 1, daily budget: ₹500 a day to ₹700 a day.");
    expect(r.raises).toBe(true);
    // Set 2 has no end date: the raise is unbounded, so the total is unknown.
    expect(r.extra).toBeNull();
    expect(r.restarts).toBe(true);
    expect(r.problem).toBe("Set 3: The end date cannot be before the start date.");
    const bounded = reviewAdSets([set("1")], { "1": { dailyBudget: 700 } }, money, new Date("2026-12-10T00:00:00Z"));
    expect(bounded.extra).toBe(200 * 22);
    expect(reviewAdSets(sets, { "1": { dailyBudget: 500 } }, money, new Date()).count).toBe(0);
  });
  it("★a campaign's budget on its ad sets is their sum, or the count; never one ad set's figure", () => {
    expect(adSetsBudgetWords([{ dailyBudget: 500 }, { dailyBudget: 300 }], money)).toBe("₹800 a day across 2 ad sets");
    expect(adSetsBudgetWords([{ lifetimeBudget: 9000 }, { lifetimeBudget: 1000 }], money)).toBe("₹10000 in all across 2 ad sets");
    expect(adSetsBudgetWords([{ dailyBudget: 500 }, { lifetimeBudget: 9000 }], money)).toBe("Set on 2 ad sets");
    expect(adSetsBudgetWords([{ dailyBudget: 500 }, {}], money)).toBe("Set on 2 ad sets");
    expect(adSetsBudgetWords([{ dailyBudget: 500 }], money)).toBe("₹500 a day across its ad set");
  });
});

import { adSetExtraKey, adSetOfExtraKey, afterLanded } from "./meta-adset-edit";
describe("afterLanded", () => {
  const held = { changes: { name: "X" }, extras: { frequencyCap: 1, "targeting:a": 2, [adSetExtraKey("1", "bidAmount")]: 3, [adSetExtraKey("2", "bidAmount")]: 4 }, adSetEdits: { "1": { dailyBudget: 700 }, "2": { dailyBudget: 650 } } };
  it("★a landed ad set request drops that ad set's changes and its own held settings only", () => {
    const left = afterLanded(held, ["1"]);
    expect(left.adSetEdits).toEqual({ "2": { dailyBudget: 650 } });
    expect(Object.keys(left.extras)).toEqual(["frequencyCap", "targeting:a", adSetExtraKey("2", "bidAmount")]);
    expect(left.changes).toEqual({ name: "X" });
  });
  it("★a landed campaign request drops its changes and every spec-row setting held for the campaign, and leaves the ad sets", () => {
    const left = afterLanded(held, [null]);
    expect(left.changes).toEqual({});
    expect(Object.keys(left.extras)).toEqual([adSetExtraKey("1", "bidAmount"), adSetExtraKey("2", "bidAmount")]);
    expect(left.adSetEdits).toEqual(held.adSetEdits);
    expect(afterLanded(held, [])).toEqual(held);
  });
  it("a held key says its ad set and setting", () => {
    expect(adSetOfExtraKey(adSetExtraKey("12", "bidAmount"))).toEqual({ adSetId: "12", setting: "bidAmount" });
    expect(adSetOfExtraKey("bidAmount")).toBeUndefined();
  });
});
