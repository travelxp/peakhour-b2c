import { describe, expect, it } from "vitest";
import type { ChangeEntry } from "@/lib/api/campaign-edit";
import { actionRows, dayWords, lastStatusChangeAt, spentLine, statusLine, statusWord, tabCount } from "./campaign-page-words";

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
    expect(statusLine({ status: "paused", log: pausedLog, zone: "America/New_York" })).toBe("paused 3 Dec");
  });
  it("paused with nothing logged does not guess a day", () => {
    expect(statusLine({ status: "paused", log: [], zone: "UTC" })).toBe("paused");
    expect(statusLine({ status: "paused", log: undefined, zone: "UTC" })).toBe("paused");
  });
  it("an undone or an ad-level pause is not the campaign's pause", () => {
    const ad = [entry({ changes: [{ setting: "adStatus", label: "Paused an ad", to: "PAUSED" }] })];
    expect(statusLine({ status: "paused", log: ad, zone: "UTC" })).toBe("paused");
    expect(lastStatusChangeAt([log("paused", "2026-12-03T20:00:00Z", { undone: true })], "paused")).toBeUndefined();
  });
  it("★archived after a pause names no day: the pause is not when it was archived", () => {
    expect(statusLine({ status: "archived", log: pausedLog, zone: "UTC" })).toBe("removed");
  });
  it("★paused on the channel after a logged resume names no day: the resume is not when it was paused", () => {
    expect(statusLine({ status: "paused", log: [log("active", "2026-12-05T09:00:00Z")], zone: "UTC" })).toBe("paused");
  });
  it("★a logged resume after the start date is the day it has been running since; the newest of several wins", () => {
    const l = [log("active", "2026-12-05T09:00:00Z"), log("active", "2026-12-10T09:00:00Z")];
    expect(statusLine({ status: "active", startDate: "2026-11-20", log: l, zone: "UTC", now: NOW })).toBe("running since 10 Dec");
    expect(statusLine({ status: "active", startDate: "2026-11-20", log: [], zone: "UTC", now: NOW })).toBe("running since 20 Nov");
  });
  it("★a channel's own word (ENABLED, disable) is read as the same status the log used", () => {
    expect(statusLine({ status: "enabled", log: [log("active", "2026-12-05T09:00:00Z")], zone: "UTC", now: NOW })).toBe("running since 5 Dec");
    expect(statusLine({ status: "disable", log: pausedLog, zone: "UTC" })).toBe("paused 3 Dec");
    expect(statusLine({ status: "ENABLE", startDate: "2026-11-20", zone: "UTC", now: NOW })).toBe("running since 20 Nov");
  });
  it("★a start date still ahead is not 'since': it is just running", () => {
    expect(statusLine({ status: "active", startDate: "2027-01-05", zone: "UTC", now: NOW })).toBe("running");
  });
  it("running says since its start day, read as that calendar day in every zone", () => {
    expect(statusLine({ status: "active", startDate: "2026-11-20", zone: "Pacific/Auckland", now: NOW })).toBe("running since 20 Nov");
    expect(statusLine({ status: "active", startDate: "2026-11-20", zone: "America/Los_Angeles", now: NOW })).toBe("running since 20 Nov");
  });
  it("running with no start date and no log is just running", () => {
    expect(statusLine({ status: "active", zone: "UTC" })).toBe("running");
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
    expect(statusLine({ status: "paused", log, zone: "UTC" })).toBe("paused 11 Dec");
  });
  it("★a start that is a moment is put on the business's day: 18:30Z is the next day in India", () => {
    const NOW = new Date("2026-12-22T10:00:00Z");
    expect(statusLine({ status: "active", startMoment: "2026-11-20T18:30:00Z", zone: "Asia/Kolkata", now: NOW })).toBe("running since 21 Nov");
    expect(statusLine({ status: "active", startMoment: "2026-11-20T18:30:00Z", zone: "America/New_York", now: NOW })).toBe("running since 20 Nov");
    expect(statusLine({ status: "active", startMoment: "2027-01-01T00:00:00Z", zone: "UTC", now: NOW })).toBe("running");
  });
  it("a status word the channel gives in its own form reads plainly", () => {
    expect(["IN_PROCESS", "WITH_ISSUES", "pending_review", "some_new_state"].map(statusWord)).toEqual(["In review", "Has issues", "In review", "Some new state"]);
  });
});

describe("CAMPDET round 3: a day only when the log is complete and its newest change is the one that matters", () => {
  const act = (to: string, at: string) => entry({ at, changes: [{ setting: "campaignStatus", label: "x", to }] });
  const NOW = new Date("2026-12-22T10:00:00Z");
  it("★a resume the manager made (nobody logged it) after a logged pause shows no day, and no start date in its place", () => {
    expect(statusLine({ status: "active", startDate: "2026-11-20", log: [act("paused", "2026-12-03T10:00:00Z")], zone: "UTC", now: NOW })).toBe("running");
  });
  it("★a log cut short (more) shows the word alone, even when its newest entry matches", () => {
    expect(statusLine({ status: "paused", log: [act("paused", "2026-12-03T10:00:00Z")], more: true, zone: "UTC", now: NOW })).toBe("paused");
    expect(statusLine({ status: "active", startDate: "2026-11-20", log: [], more: true, zone: "UTC", now: NOW })).toBe("running");
  });
  it("a complete log whose newest change is the current status still names the day", () => {
    expect(statusLine({ status: "paused", log: [act("active", "2026-12-01T10:00:00Z"), act("paused", "2026-12-03T10:00:00Z")], more: false, zone: "UTC", now: NOW })).toBe("paused 3 Dec");
  });
});
