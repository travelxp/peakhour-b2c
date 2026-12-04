import { describe, expect, it } from "vitest";
import { WRITABLE_FIELDS, budgetRaise, changeCount, daysLeft, effectiveChanges, extraSpend, fieldsForRow, googleSettingsBody, mayRestartLearning, metaEditBodies, parseCampaignRef, toMinorString, type CampaignCurrent } from "./campaign-edit";
import { CHANNEL_SETTINGS_SPEC } from "./channel-settings-spec";

const cur: CampaignCurrent = { name: "Hampers", dailyBudget: 800, endDate: "2026-12-24", startDate: "2026-11-20", countries: ["IN"], ageMin: 25, ageMax: 60 };

describe("parseCampaignRef", () => {
  it("reads the channel from the address or from the id", () => {
    expect(parseCampaignRef("123", "meta")).toEqual({ channel: "meta", id: "123" });
    expect(parseCampaignRef("google%3Aabc", null)).toEqual({ channel: "google", id: "abc" });
    expect(parseCampaignRef("123", "myspace")).toEqual({ channel: null, id: "123" });
  });
});

describe("changes", () => {
  it("counts only what differs from the live campaign", () => {
    expect(changeCount({ name: "Hampers", dailyBudget: 1000 }, cur)).toBe(1);
    expect(effectiveChanges({ countries: ["IN"] }, cur)).toEqual({});
    expect(changeCount({}, cur)).toBe(0);
  });
  it("sees a budget raise and its size", () => {
    expect(budgetRaise({ dailyBudget: 1000 }, cur)).toMatchObject({ raises: true, from: 800, to: 1000, kind: "daily", percent: 25 });
    expect(budgetRaise({ dailyBudget: 700 }, cur).raises).toBe(false);
    expect(budgetRaise({}, cur).raises).toBe(false);
  });
  it("warns of a relearn above 20% on Meta only", () => {
    expect(mayRestartLearning("meta", { dailyBudget: 1000 }, cur)).toBe(true);
    expect(mayRestartLearning("meta", { dailyBudget: 900 }, cur)).toBe(false);
    expect(mayRestartLearning("google", { dailyBudget: 1000 }, cur)).toBe(false);
  });
  it("works out the most extra a daily raise can spend before the end", () => {
    const today = new Date("2026-12-20T08:00:00Z");
    expect(daysLeft("2026-12-24", today)).toBe(5);
    expect(daysLeft("2026-12-01", today)).toBeNull();
    expect(extraSpend({ dailyBudget: 1000 }, cur, today)).toBe(1000);
    expect(extraSpend({ dailyBudget: 1000 }, { ...cur, endDate: null }, today)).toBeNull();
    expect(extraSpend({ dailyBudget: 700 }, cur, today)).toBe(0);
  });
});

describe("write bodies", () => {
  it("sends Meta minor units as a string, by the account's currency exponent", () => {
    expect(toMinorString(1000, "INR")).toBe("100000");
    expect(toMinorString(1000, "JPY")).toBe("1000");
    expect(toMinorString(12.5, "USD")).toBe("1250");
  });
  it("splits Meta changes between the campaign and the ad set", () => {
    const b = metaEditBodies({ name: "New", dailyBudget: 1000, endDate: "2026-12-30", countries: ["IN", "GB"], ageMin: 30 }, "INR");
    expect(b.campaign).toEqual({ name: "New", dailyBudget: "100000" });
    expect(b.adSet).toMatchObject({ endTime: "2026-12-30T23:59:00", targeting: { countries: ["IN", "GB"], ageMin: 30 } });
    expect(metaEditBodies({}, "INR")).toEqual({});
  });
  it("builds the Google settings body", () => {
    expect(googleSettingsBody({ name: "X", dailyBudget: 530, endDate: null })).toEqual({ name: "X", dailyBudget: { amount: 530 }, endDate: null });
  });
});

describe("what is editable", () => {
  it("lets Meta and Google write only what their routes accept, and LinkedIn and X nothing", () => {
    expect(WRITABLE_FIELDS.google).toEqual(["name", "dailyBudget", "endDate"]);
    expect(WRITABLE_FIELDS.linkedin).toEqual([]);
    expect(WRITABLE_FIELDS.x).toEqual([]);
  });
  it("maps spec rows to the fields they write", () => {
    expect(fieldsForRow("meta", "budget", cur)).toEqual(["dailyBudget"]);
    expect(fieldsForRow("meta", "budget", { name: "x", lifetimeBudget: 5000 })).toEqual(["lifetimeBudget"]);
    expect(fieldsForRow("meta", "age_gender_language", cur)).toEqual(["ageMin", "ageMax"]);
    expect(fieldsForRow("google", "dates", cur)).toEqual(["endDate"]);
    expect(fieldsForRow("meta", "bid_strategy", cur)).toEqual([]);
    expect(fieldsForRow("linkedin", "budget", cur)).toEqual([]);
  });
  it("only maps rows the spec really has", () => {
    for (const ch of ["meta", "google"] as const) {
      const keys = new Set(CHANNEL_SETTINGS_SPEC[ch].groups.flatMap((g) => g.rows.map((r) => r.key)));
      for (const k of ["budget", "schedule", "locations", "age_gender_language", "dates"]) if (fieldsForRow(ch, k, cur).length) expect(keys.has(k)).toBe(true);
    }
  });
});
