import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChangeEntry } from "@/lib/api/campaign-edit";
import { actionRows, canResume, dayWords, lastStatusChangeAt, plusIf, spentLine, statusLine, statusWord, tabCount } from "./campaign-page-words";

// ★the clock is pinned to 2026: a December 2026 day gains its year once 2027 starts, which is right in the app and failed these fixed-date expectations on 1 Jan 2027
beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-26T10:00:00Z")); });
afterEach(() => { vi.useRealTimers(); });

const entry = (over: Partial<ChangeEntry>): ChangeEntry => ({ id: "1", source: "person", kind: "action", at: "2026-12-03T20:00:00Z", changes: [], relearn: false, partial: false, undone: false, undoable: false, ...over });
const money = (n: number) => `₹${n.toLocaleString("en-IN")}`;

describe("dayWords", () => {
  it("names the day in the BUSINESS's zone, not the browser's: 20:00 UTC on 3 Dec is already 4 Dec in India", () => {
    expect(dayWords("2026-12-03T20:00:00Z", "Asia/Kolkata")).toBe("4 Dec");
    expect(dayWords("2026-12-03T20:00:00Z", "America/New_York")).toBe("3 Dec");
  });
  it("a bad date or zone says nothing rather than a wrong day", () => {
    expect(dayWords("nope", "Asia/Kolkata")).toBeUndefined();
    expect(dayWords("2026-12-03T20:00:00Z", "Not/AZone")).toBeUndefined();
    expect(dayWords(undefined, "UTC")).toBeUndefined();
  });
});

describe("statusLine", () => {
  const log = (to: string, at: string, over: Partial<ChangeEntry> = {}) => entry({ at, changes: [{ setting: "campaignStatus", label: "x", to }], ...over });
  const pausedLog = [log("paused", "2026-12-03T20:00:00Z")];
  const NOW = new Date("2026-12-22T10:00:00Z");
  it("paused names the day it was paused, from the log", () => {
    expect(statusLine({ known: true, modifiedAt: "2026-11-01T00:00:00Z", status: "paused", log: pausedLog, zone: "America/New_York" })).toBe("paused 3 Dec");
  });
  it("paused with nothing logged does not guess a day", () => {
    expect(statusLine({ known: true, status: "paused", log: [], zone: "UTC" })).toBe("paused");
    expect(statusLine({ known: true, status: "paused", log: undefined, zone: "UTC" })).toBe("paused");
  });
  it("an undone or an ad-level pause is not the campaign's pause", () => {
    const ad = [entry({ changes: [{ setting: "adStatus", label: "Paused an ad", to: "PAUSED" }] })];
    expect(statusLine({ known: true, status: "paused", log: ad, zone: "UTC" })).toBe("paused");
    expect(lastStatusChangeAt([log("paused", "2026-12-03T20:00:00Z", { undone: true })], "paused")).toBeUndefined();
  });
  it("★archived after a pause names no day: the pause is not when it was archived", () => {
    expect(statusLine({ known: true, status: "archived", log: pausedLog, zone: "UTC" })).toBe("removed");
  });
  it("★paused on the channel after a logged resume names no day: the resume is not when it was paused", () => {
    expect(statusLine({ known: true, status: "paused", log: [log("active", "2026-12-05T09:00:00Z")], zone: "UTC" })).toBe("paused");
  });
  it("★★with nothing logged, \"since <start>\" needs the channel's own last-change time to be no later than the start; without it the header says just running", () => {
    const base = { known: true, status: "active", startDate: "2026-11-20", log: [] as never[], zone: "UTC", now: NOW } as const;
    expect(statusLine({ ...base })).toBe("running");
    expect(statusLine({ ...base, modifiedAt: "2026-11-19T10:00:00Z" })).toBe("running since 20 Nov");
    // Changed on the start day itself still counts (the whole day is the start); changed after it does not.
    expect(statusLine({ ...base, modifiedAt: "2026-11-20T23:00:00Z" })).toBe("running since 20 Nov");
    expect(statusLine({ ...base, modifiedAt: "2026-11-21T00:30:00Z" })).toBe("running");
  });
  it("★a logged resume after the start date is the day it has been running since; the newest of several wins", () => {
    const l = [log("active", "2026-12-05T09:00:00Z"), log("active", "2026-12-10T09:00:00Z")];
    expect(statusLine({ known: true, modifiedAt: "2026-11-01T00:00:00Z", status: "active", startDate: "2026-11-20", log: l, zone: "UTC", now: NOW })).toBe("running since 10 Dec");
    expect(statusLine({ known: true, modifiedAt: "2026-11-01T00:00:00Z", status: "active", startDate: "2026-11-20", log: [], zone: "UTC", now: NOW })).toBe("running since 20 Nov");
  });
  it("★a channel's own word (ENABLED, disable) is read as the same status the log used", () => {
    expect(statusLine({ known: true, modifiedAt: "2026-11-01T00:00:00Z", status: "enabled", log: [log("active", "2026-12-05T09:00:00Z")], zone: "UTC", now: NOW })).toBe("running since 5 Dec");
    expect(statusLine({ known: true, modifiedAt: "2026-11-01T00:00:00Z", status: "disable", log: pausedLog, zone: "UTC" })).toBe("paused 3 Dec");
    expect(statusLine({ known: true, modifiedAt: "2026-11-01T00:00:00Z", status: "ENABLE", startDate: "2026-11-20", zone: "UTC", now: NOW })).toBe("running since 20 Nov");
  });
  it("★a start date still ahead is not 'since': it is just running", () => {
    expect(statusLine({ known: true, status: "active", startDate: "2027-01-05", zone: "UTC", now: NOW })).toBe("running");
  });
  it("running says since its start day, read as that calendar day in every zone", () => {
    expect(statusLine({ known: true, modifiedAt: "2026-11-01T00:00:00Z", status: "active", startDate: "2026-11-20", zone: "Pacific/Auckland", now: NOW })).toBe("running since 20 Nov");
    expect(statusLine({ known: true, modifiedAt: "2026-11-01T00:00:00Z", status: "active", startDate: "2026-11-20", zone: "America/Los_Angeles", now: NOW })).toBe("running since 20 Nov");
  });
  it("running with no start date and no log is just running", () => {
    expect(statusLine({ known: true, status: "active", zone: "UTC" })).toBe("running");
  });
});

describe("spentLine", () => {
  it("spent of the total budget when there is one", () => expect(spentLine(18500, 25000, money)).toBe("₹18,500 spent of ₹25,000"));
  it("a daily budget is not a total: no 'of'", () => expect(spentLine(18500, undefined, money)).toBe("₹18,500 spent"));
  it("no spend reported says nothing, never zero", () => expect(spentLine(undefined, 25000, money)).toBeUndefined());
});

describe("tabCount", () => {
  it("never shows zero or a guess", () => {
    expect(tabCount(0)).toBeUndefined();
    expect(tabCount(undefined)).toBeUndefined();
    expect(tabCount(4)).toBe(4);
  });
});

describe("statusWord and actionRows", () => {
  it("words each channel's status the same", () => {
    expect(["ACTIVE", "enabled", "enable"].map(statusWord)).toEqual(["Running", "Running", "Running"]);
    expect(["PAUSED", "disable"].map(statusWord)).toEqual(["Paused", "Paused"]);
    expect(statusWord("REMOVED")).toBe("Removed");
    expect(statusWord(undefined)).toBeUndefined();
  });
  it("an ad pause reads Ad and Status: Running to Paused", () => {
    const e = entry({ changes: [{ setting: "adStatus", label: "Paused an ad", from: "ACTIVE", to: "PAUSED", subject: { kind: "ad", id: "9", name: "Hamper on white" } }] });
    expect(actionRows(e, () => undefined)).toEqual([{ label: "Ad", value: "Hamper on white" }, { label: "Status", value: "Running to Paused" }]);
  });
  it("an ad the api did not name is named from what the page has loaded, else left out", () => {
    const e = entry({ changes: [{ setting: "adStatus", label: "Paused an ad", to: "PAUSED", subject: { kind: "ad", id: "9" } }] });
    expect(actionRows(e, (id) => (id === "9" ? "Carousel" : undefined))).toEqual([{ label: "Ad", value: "Carousel" }, { label: "Status", value: "Paused" }]);
    expect(actionRows(e, () => undefined)).toEqual([{ label: "Status", value: "Paused" }]);
  });
  it("an empty subject name falls through to what the page has loaded", () => {
    const e = entry({ changes: [{ setting: "adStatus", label: "Paused an ad", to: "PAUSED", subject: { kind: "ad", id: "9", name: " " } }] });
    expect(actionRows(e, () => "Carousel")[0]).toEqual({ label: "Ad", value: "Carousel" });
  });
  it("an old action row with no subject still shows its status", () => {
    expect(actionRows(entry({ changes: [{ setting: "adStatus", label: "Turned on an ad", to: "ENABLED" }] }), () => undefined)).toEqual([{ label: "Status", value: "Running" }]);
  });
});

describe("CAMPDET round 2: the header day", () => {
  const act = (to: string, at: string, kind: ChangeEntry["kind"] = "action") => entry({ kind, at, changes: [{ setting: "campaignStatus", label: "x", to }] });
  it("★an undo that put the status back counts as a change into it, at its own time (paused 3 Dec, resumed 10 Dec, undone 11 Dec: paused 11 Dec)", () => {
    const log = [act("paused", "2026-12-03T10:00:00Z"), act("active", "2026-12-10T10:00:00Z"), act("paused", "2026-12-11T10:00:00Z", "undo")];
    expect(statusLine({ known: true, modifiedAt: "2026-11-01T00:00:00Z", status: "paused", log, zone: "UTC" })).toBe("paused 11 Dec");
  });
  it("a status word the channel gives in its own form reads plainly", () => {
    expect(["IN_PROCESS", "WITH_ISSUES", "pending_review", "some_new_state"].map(statusWord)).toEqual(["In review", "Has issues", "In review", "Some new state"]);
  });
});

describe("CAMPDET round 3: a day only when the log is complete and its newest change is the one that matters", () => {
  const act = (to: string, at: string) => entry({ at, changes: [{ setting: "campaignStatus", label: "x", to }] });
  const NOW = new Date("2026-12-22T10:00:00Z");
  it("★a resume the manager made (nobody logged it) after a logged pause shows no day, and no start date in its place", () => {
    expect(statusLine({ known: true, status: "active", startDate: "2026-11-20", log: [act("paused", "2026-12-03T10:00:00Z")], zone: "UTC", now: NOW })).toBe("running");
  });
  it("★a log cut short (more) still names the day of its newest entry (the newest changes are the ones in the page), but never guesses a start date", () => {
    expect(statusLine({ known: true, modifiedAt: "2026-11-01T00:00:00Z", status: "paused", log: [act("paused", "2026-12-03T10:00:00Z")], more: true, zone: "UTC", now: NOW })).toBe("paused 3 Dec");
    expect(statusLine({ known: true, modifiedAt: "2026-11-01T00:00:00Z", status: "active", log: [act("active", "2026-12-03T10:00:00Z")], more: true, zone: "UTC", now: NOW })).toBe("running since 3 Dec");
    expect(statusLine({ known: true, status: "active", startDate: "2026-11-20", log: [], more: true, zone: "UTC", now: NOW })).toBe("running");
  });
  it("a complete log whose newest change is the current status still names the day", () => {
    expect(statusLine({ known: true, modifiedAt: "2026-11-01T00:00:00Z", status: "paused", log: [act("active", "2026-12-01T10:00:00Z"), act("paused", "2026-12-03T10:00:00Z")], more: false, zone: "UTC", now: NOW })).toBe("paused 3 Dec");
  });
});

describe("CAMPDET round 4", () => {
  const act = (to: string, at: string, over: Partial<ChangeEntry> = {}) => entry({ at, changes: [{ setting: "campaignStatus", label: "x", to }], ...over });
  const NOW = new Date("2026-12-22T10:00:00Z");
  it("★a log that is not known (loading or failed) says the status word alone, with no day and no start date", () => {
    const log = [act("paused", "2026-12-03T10:00:00Z")];
    expect(statusLine({ known: false, status: "paused", log, zone: "UTC", now: NOW })).toBe("paused");
    expect(statusLine({ known: false, status: "active", startDate: "2026-11-20", log: undefined, zone: "UTC", now: NOW })).toBe("running");
    expect(statusLine({ known: true, modifiedAt: "2026-11-01T00:00:00Z", status: "paused", log, zone: "UTC", now: NOW })).toBe("paused 3 Dec");
  });
  it("★the api's real undo row (from: what the undo replaced, to: what it put back) reads as a change into `to`; an undo of another setting moves nothing", () => {
    // The shape `insertUndo` writes: kind undo, undoOf the edit, changes[{ setting, label, from: value before the undo, to: restored value }].
    const undoOfStatus = entry({ kind: "undo", at: "2026-12-10T10:00:00Z", changes: [{ setting: "campaignStatus", label: "Status", from: "PAUSED", to: "ACTIVE" }] });
    expect(statusLine({ known: true, modifiedAt: "2026-11-01T00:00:00Z", status: "active", log: [act("paused", "2026-12-03T10:00:00Z"), undoOfStatus], zone: "UTC", now: NOW })).toBe("running since 10 Dec");
    expect(statusLine({ known: true, status: "paused", log: [act("paused", "2026-12-03T10:00:00Z"), undoOfStatus], zone: "UTC", now: NOW })).toBe("paused");
    const undoOfBudget = entry({ kind: "undo", at: "2026-12-12T10:00:00Z", changes: [{ setting: "dailyBudget", label: "Daily budget", from: 900, to: 500 }] });
    expect(statusLine({ known: true, modifiedAt: "2026-11-01T00:00:00Z", status: "paused", log: [act("paused", "2026-12-03T10:00:00Z"), undoOfBudget], zone: "UTC", now: NOW })).toBe("paused 3 Dec");
  });
  it("★every channel's paused (and running) words read the same", () => {
    const paused = ["PAUSED", "paused", "CAMPAIGN_PAUSED", "ADSET_PAUSED", "DISABLE", "STATUS_DISABLE", "CAMPAIGN_STATUS_DISABLE", "campaign_paused", "adset_paused"];
    for (const w of paused) expect([w, statusWord(w)]).toEqual([w, "Paused"]);
    const running = ["ACTIVE", "ENABLED", "ENABLE", "STATUS_ENABLE", "CAMPAIGN_STATUS_ENABLE"];
    for (const w of running) expect([w, statusWord(w)]).toEqual([w, "Running"]);
  });
  it("★the newest status change is found by its moment, not by the text of its time", () => {
    // "…:00Z" and "…:00.000+05:30" do not sort as the instants they are.
    const early = act("paused", "2026-12-03T20:00:00.000Z");
    const later = act("active", "2026-12-04T00:30:00+05:30"); // 2026-12-03T19:00Z: EARLIER than `early` as an instant, later as text
    expect(statusLine({ known: true, modifiedAt: "2026-11-01T00:00:00Z", status: "paused", log: [later, early], zone: "UTC", now: NOW })).toBe("paused 3 Dec");
    expect(statusLine({ known: true, modifiedAt: "2026-11-01T00:00:00Z", status: "paused", log: [early, later], zone: "UTC", now: NOW })).toBe("paused 3 Dec");
  });
  it("a tab count never reads 0+", () => {
    expect(plusIf(tabCount(0), true)).toBeUndefined();
    expect(plusIf(tabCount(undefined), true)).toBeUndefined();
    expect(plusIf(tabCount(100), true)).toBe("100+");
    expect(plusIf(tabCount(4), false)).toBe(4);
  });
});

describe("CAMPDET round 5", () => {
  it("★a keyword action names the keyword", () => {
    const e = entry({ changes: [{ setting: "keywordStatus", label: "Paused the keyword", from: "ENABLED", to: "PAUSED", subject: { kind: "keyword", id: "1~2", name: "green cardamom" } }] });
    expect(actionRows(e, () => undefined)).toEqual([{ label: "Keyword", value: "green cardamom" }, { label: "Status", value: "Running to Paused" }]);
    const unnamed = entry({ changes: [{ setting: "keywordStatus", label: "Paused the keyword", to: "PAUSED", subject: { kind: "keyword", id: "1~2" } }] });
    expect(actionRows(unnamed, () => undefined)).toEqual([{ label: "Status", value: "Paused" }]);
  });
  it("★★Resume is offered for every status that is not running, ended or deleted (round 13), and a status with no word offers nothing", () => {
    for (const s of ["paused", "PAUSED", "DISABLE", "draft", "DRAFT", "review", "in_process", "pending_review", "disapproved", "with_issues", "scheduled", "some_new_state"]) expect([s, canResume(s)]).toEqual([s, true]);
    for (const s of ["archived", "removed", "deleted", "completed", "ended", "active", "ENABLE", undefined, ""]) expect([s, canResume(s)]).toEqual([s, false]);
  });
  it("★★each channel's paused-type word reads Paused, a known word keeps its meaning, and an unknown one is title-cased", () => {
    // Meta (and its effective words), Google, LinkedIn, X, TikTok.
    for (const s of ["PAUSED", "CAMPAIGN_PAUSED", "ADSET_PAUSED", "AD_PAUSED"]) expect([s, statusWord(s)]).toEqual([s, "Paused"]);
    for (const s of ["DISABLE", "STATUS_DISABLE", "CAMPAIGN_STATUS_DISABLE", "ADGROUP_STATUS_DISABLE"]) expect([s, statusWord(s)]).toEqual([s, "Paused"]);
    for (const s of ["ENABLED", "ENABLE", "ACTIVE", "STATUS_ENABLE"]) expect([s, statusWord(s)]).toEqual([s, "Running"]);
    expect(statusWord("some_new_state")).toBe("Some new state");
  });
});

describe("CAMPDET round 6: the year, when it is not this year", () => {
  const NOW = new Date("2026-12-22T10:00:00Z");
  it("★a day in the current year of the business's zone has no year; any other has one", () => {
    expect(dayWords("2026-12-03T10:00:00Z", "UTC", NOW)).toBe("3 Dec");
    expect(dayWords("2025-12-21T10:00:00Z", "UTC", NOW)).toBe("21 Dec 2025");
    // 20:00 UTC on 31 Dec 2026 is already 1 Jan 2027 in India, and "now" is read in the business's zone too.
    expect(dayWords("2026-12-31T20:00:00Z", "Asia/Kolkata", NOW)).toBe("1 Jan 2027");
    expect(dayWords("2026-01-01T00:30:00Z", "America/New_York", new Date("2026-06-01T00:00:00Z"))).toBe("31 Dec 2025");
  });
  it("★a status line a year later says which year", () => {
    expect(statusLine({ known: true, modifiedAt: "2025-11-01T00:00:00Z", status: "paused", log: [entry({ at: "2025-12-21T10:00:00Z", changes: [{ setting: "campaignStatus", label: "x", to: "paused" }] })], zone: "UTC", now: NOW })).toBe("paused 21 Dec 2025");
    expect(statusLine({ known: true, modifiedAt: "2025-11-01T00:00:00Z", status: "active", startDate: "2025-11-20", zone: "UTC", now: NOW })).toBe("running since 20 Nov 2025");
  });
});

describe("CAMPDET round 7: a logged day is shown only when it can be confirmed", () => {
  const NOW = new Date("2026-12-22T10:00:00Z");
  const paused = (at: string) => entry({ at, changes: [{ setting: "campaignStatus", label: "x", to: "paused" }] });
  const resumed = (at: string) => entry({ at, changes: [{ setting: "campaignStatus", label: "x", to: "active" }] });
  it("★the channel says when the campaign last changed: the day is shown only when the logged entry is at least that new", () => {
    const log = [paused("2026-12-03T10:00:00Z")];
    expect(statusLine({ known: true, status: "paused", log, modifiedAt: "2026-12-03T09:59:00Z", zone: "UTC", now: NOW })).toBe("paused 3 Dec");
    // The manager changed it after Peakhour did: the logged day is the wrong one.
    expect(statusLine({ known: true, status: "paused", log, modifiedAt: "2026-12-10T08:00:00Z", zone: "UTC", now: NOW })).toBe("paused");
    // A few seconds of two clocks do not hide a day.
    expect(statusLine({ known: true, status: "paused", log, modifiedAt: "2026-12-03T10:01:00Z", zone: "UTC", now: NOW })).toBe("paused 3 Dec");
    expect(statusLine({ known: true, status: "active", startDate: "2026-11-20", log: [resumed("2026-12-03T10:00:00Z")], modifiedAt: "2026-12-10T08:00:00Z", zone: "UTC", now: NOW })).toBe("running");
  });
  it("★★a channel that reports no change time shows just the word, however few changes are logged: a change made in the channel's own manager is never in the log", () => {
    // A Google campaign paused in Peakhour, resumed and paused again in Google Ads: the log holds one pause, the header must not date it.
    expect(statusLine({ known: true, status: "paused", log: [paused("2026-12-03T10:00:00Z")], zone: "UTC", now: NOW })).toBe("paused");
    expect(statusLine({ known: true, status: "paused", log: [paused("2026-12-03T10:00:00Z")], more: false, zone: "UTC", now: NOW })).toBe("paused");
    expect(statusLine({ known: true, status: "active", startDate: "2026-11-20", log: [resumed("2026-12-03T10:00:00Z")], zone: "UTC", now: NOW })).toBe("running");
    expect(statusLine({ known: true, status: "paused", log: [resumed("2026-12-01T10:00:00Z"), paused("2026-12-03T10:00:00Z")], zone: "UTC", now: NOW })).toBe("paused");
    expect(statusLine({ known: true, status: "paused", log: [paused("2026-12-03T10:00:00Z")], modifiedAt: "not a time", zone: "UTC", now: NOW })).toBe("paused");
    // With the channel's own time confirming it, the day is shown.
    expect(statusLine({ known: true, status: "paused", log: [paused("2026-12-03T10:00:00Z")], modifiedAt: "2026-12-03T09:59:00Z", zone: "UTC", now: NOW })).toBe("paused 3 Dec");
  });
  it("★a campaign in review is In review, and is not offered Resume", () => {
    expect(statusWord("review")).toBe("In review");
    expect(canResume("review")).toBe(true);
    expect(canResume("draft")).toBe(true);
  });
  it("★an ad group's change names the ad group, in the merchant's status words", () => {
    const e = entry({ changes: [{ setting: "adSetStatus", label: "Paused an ad set", from: "ACTIVE", to: "PAUSED", subject: { kind: "ad_set", id: "7", name: "Autumn set" } }, { setting: "lineItemStatus", label: "Paused an ad group", from: "ACTIVE", to: "PAUSED", subject: { kind: "line_item", id: "li1", name: "Spring audience" } }] });
    expect(actionRows(e, () => undefined)).toEqual([{ label: "Ad set", value: "Autumn set" }, { label: "Status", value: "Running to Paused" }, { label: "Ad group", value: "Spring audience" }, { label: "Status", value: "Running to Paused" }]);
  });
});

describe("★2026-12-23 rounds 15-16: an unconfirmed change is not a known status", () => {
  it("Meta paused 1 Dec (confirmed), then a pause on 10 Dec whose answer never came (unconfirmed): the header names NO day, never the older '1 Dec' (nor '10 Dec')", () => {
    const log = [
      entry({ at: "2026-12-01T10:00:00Z", changes: [{ setting: "campaignStatus", label: "x", to: "PAUSED" }] }),
      entry({ id: "2", at: "2026-12-10T10:00:00Z", changes: [{ setting: "campaignStatus", label: "x", to: "PAUSED", unconfirmed: true }] }),
    ];
    expect(statusLine({ known: true, status: "paused", log, modifiedAt: "2026-12-01T09:59:00Z", zone: "UTC", now: new Date("2026-12-22T10:00:00Z") })).toBe("paused");
    expect(lastStatusChangeAt(log, "paused")).toBeUndefined();
    // A confirmed entry newer than the unconfirmed one still dates it.
    expect(lastStatusChangeAt([log[1]!, entry({ id: "3", at: "2026-12-11T10:00:00Z", changes: [{ setting: "campaignStatus", label: "x", to: "PAUSED" }] })], "paused")).toBe("2026-12-11T10:00:00Z");
    // Only an unconfirmed entry: no day at all.
    expect(lastStatusChangeAt([log[1]!], "paused")).toBeUndefined();
  });
});
