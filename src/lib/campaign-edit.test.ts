import { describe, expect, it } from "vitest";
import { extraKeyFor, writableFieldsFor, WRITABLE_FIELDS, budgetRaise, changeCount, changesToBody, daysLeft, effectiveChanges, extraSpend, fieldsForRow, mayRestartLearning, parseCampaignRef, type CampaignCurrent } from "./campaign-edit";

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
  it("warns of a relearn for a changed Meta audience and for new Google bidding, not for a rename", () => {
    expect(mayRestartLearning("meta", { countries: ["IN", "GB"] }, cur)).toBe(true);
    expect(mayRestartLearning("meta", { ageMin: 30 }, cur)).toBe(true);
    expect(mayRestartLearning("google", { bidding: { strategy: "TARGET_CPA", form: "standard", target: 4 } }, cur)).toBe(true);
    expect(mayRestartLearning("meta", { name: "New" }, cur)).toBe(false);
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

describe("the batched save body", () => {
  it("sends every changed field once, with what it is now (null when there was nothing), in the units the page shows", () => {
    expect(changesToBody({ name: "New", dailyBudget: 1000, endDate: "2026-12-30" }, { ...cur, endDate: null })).toEqual([
      { setting: "name", from: "Hampers", to: "New" },
      { setting: "dailyBudget", from: 800, to: 1000 },
      { setting: "endDate", from: null, to: "2026-12-30" },
    ]);
    expect(changesToBody({}, cur)).toEqual([]);
  });
  it("leaves out a field that was cleared to undefined", () => {
    expect(changesToBody({ name: undefined, ageMin: 30 }, cur)).toEqual([{ setting: "ageMin", from: 25, to: 30 }]);
  });
});

describe("what is editable", () => {
  it("lets Meta and Google write only what their routes accept, and LinkedIn and X nothing", () => {
    expect(WRITABLE_FIELDS.google).toEqual(["name", "dailyBudget", "endDate", "network", "bidding"]);
    expect(WRITABLE_FIELDS.linkedin).toEqual([]);
    expect(WRITABLE_FIELDS.x).toEqual(["name", "dailyBudget", "lifetimeBudget", "startDate", "endDate"]);
  });
  const live = (liveKeys: string[], editableLive = true) => ({ editableLive, liveKeys });
  it("maps a row's liveKeys to the fields a running campaign can write", () => {
    expect(fieldsForRow("meta", live(["dailyBudget", "lifetimeBudget"]), cur)).toEqual(["dailyBudget"]);
    expect(fieldsForRow("meta", live(["dailyBudget", "lifetimeBudget"]), { name: "x", lifetimeBudget: 5000 })).toEqual(["lifetimeBudget"]);
    expect(fieldsForRow("meta", live(["startDate", "endDate"]), cur)).toEqual(["startDate", "endDate"]);
    expect(fieldsForRow("meta", live(["ageMin"]), cur)).toEqual(["ageMin"]);
    expect(fieldsForRow("google", live(["endDate"]), cur)).toEqual(["endDate"]);
    expect(fieldsForRow("google", live(["network"]), cur)).toEqual(["network"]);
    expect(fieldsForRow("google", live(["bidding"]), cur)).toEqual(["bidding"]);
  });
  it("maps nothing for a row that is not editable live, or a key the channel's route cannot write", () => {
    expect(fieldsForRow("meta", live(["dailyBudget"], false), cur)).toEqual([]);
    expect(fieldsForRow("google", live(["lifetimeBudget"]), cur)).toEqual([]);
    expect(fieldsForRow("linkedin", live(["bidding"]), cur)).toEqual([]);
    expect(fieldsForRow("meta", { editableLive: true }, cur)).toEqual([]);
  });
});

describe("TikTok on the campaign page", () => {
  it("is read from the address, as a prefix or as ?channel=", () => {
    expect(parseCampaignRef("tiktok%3A65abc", null)).toEqual({ channel: "tiktok", id: "65abc" });
    expect(parseCampaignRef("65abc", "tiktok")).toEqual({ channel: "tiktok", id: "65abc" });
  });
  it("★its one live budget row edits the lifetime figure when the campaign has one, else the daily one", () => {
    const row = { editableLive: true, liveKeys: ["budget"] } as never;
    expect(fieldsForRow("tiktok", row, { name: "a", dailyBudget: 66, lifetimeBudget: 1000 })).toEqual(["lifetimeBudget"]);
    expect(fieldsForRow("tiktok", row, { name: "a", dailyBudget: 66 })).toEqual(["dailyBudget"]);
    expect(fieldsForRow("tiktok", { editableLive: true, liveKeys: ["status"] } as never, { name: "a", dailyBudget: 66 })).toEqual([]);
    expect(fieldsForRow("tiktok", { editableLive: false, liveKeys: ["budget"] } as never, { name: "a", dailyBudget: 66 })).toEqual([]);
  });
  it("★either budget goes to the api as the one `budget` setting; other channels are unchanged", () => {
    const c = { name: "a", dailyBudget: 66, lifetimeBudget: 1000 };
    expect(changesToBody({ lifetimeBudget: 1500 }, c, "tiktok")).toEqual([{ setting: "budget", from: 1000, to: 1500 }]);
    expect(changesToBody({ dailyBudget: 50 }, c, "tiktok")).toEqual([{ setting: "budget", from: 66, to: 50 }]);
    expect(changesToBody({ dailyBudget: 50 }, c, "meta")).toEqual([{ setting: "dailyBudget", from: 66, to: 50 }]);
  });
});

describe("what the api says a campaign can write", () => {
  it("the page's own editors follow the api's list once it has answered, and its own list before", () => {
    expect(writableFieldsFor("meta", undefined)).toEqual([...WRITABLE_FIELDS.meta]);
    expect(writableFieldsFor("meta", ["dailyBudget", "endDate", "somethingNew"])).toEqual(["dailyBudget", "endDate"]);
    expect(writableFieldsFor("linkedin", ["name", "dailyBudget"])).toEqual(["name", "dailyBudget"]);
    expect(writableFieldsFor("x", [])).toEqual([]);
    expect(writableFieldsFor("tiktok", ["budget", "status"])).toEqual(["dailyBudget", "lifetimeBudget"]);
  });
  it("★fieldsForRow keeps to the fields the api lists: a field it no longer lists reads 'Change in the ads manager'", () => {
    const row = { editableLive: true, liveKeys: ["dailyBudget", "lifetimeBudget"] };
    expect(fieldsForRow("meta", row, cur)).toEqual(["dailyBudget"]);
    expect(fieldsForRow("meta", row, cur, [])).toEqual([]);
    expect(fieldsForRow("linkedin", row, cur, ["dailyBudget"])).toEqual(["dailyBudget"]);
  });
  it("a row with one api key the page has no editor for is edited through its own spec editor; anything else is not", () => {
    const row = (liveKeys: string[], editableLive = true) => ({ editableLive, liveKeys, availability: "editable" as const });
    expect(extraKeyFor(row(["frequencyCap"]), ["frequencyCap", "name"])).toBe("frequencyCap");
    expect(extraKeyFor(row(["frequencyCap"]), undefined)).toBeUndefined();
    expect(extraKeyFor(row(["frequencyCap"]), ["name"])).toBeUndefined();
    expect(extraKeyFor(row(["frequencyCap", "other"]), ["frequencyCap", "other"])).toBeUndefined();
    expect(extraKeyFor(row(["dailyBudget"]), ["dailyBudget"])).toBeUndefined();
    expect(extraKeyFor(row(["frequencyCap"], false), ["frequencyCap"])).toBeUndefined();
  });
});

describe("★RG-L-02 LinkedIn audience rows as one targeting object", () => {
  it("maps every row the way the starter does, and back", async () => {
    const { targetingFromRows, rowsFromTargeting, linkedinTargetingChange } = await import("./campaign-edit");
    const rows = { job_titles: ["Marketing Manager"], job_titles_exclude: ["Intern"], genders: ["MALE"], match_all: ["titles"], matched: { include: ["urn:li:adSegment:1"], exclude: [] }, locations_language: { include: [{ kind: "city", key: "k", name: "Kochi" }], exclude: [] } };
    const t = targetingFromRows(rows);
    expect(t).toEqual({ include: { titles: ["Marketing Manager"], genders: ["MALE"], locations: ["Kochi"] }, exclude: { titles: ["Intern"] }, matchAll: ["titles"], matchedInclude: ["urn:li:adSegment:1"] });
    expect(targetingFromRows(rowsFromTargeting(t))).toEqual(t);
    expect(targetingFromRows({})).toBeUndefined();
    expect(linkedinTargetingChange(rows, {})).toBeUndefined();
    expect(linkedinTargetingChange({}, { job_titles: ["a"] })).toEqual({ setting: "targeting", from: null, to: { include: { titles: ["a"] } } });
  });
});
