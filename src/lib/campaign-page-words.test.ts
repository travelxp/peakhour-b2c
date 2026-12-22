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
  const pausedLog = [entry({ changes: [{ setting: "campaignStatus", label: "Paused the campaign", from: "active", to: "paused" }] })];
  it("paused names the day it was paused, from the log", () => {
    expect(statusLine({ running: false, statusWord: "Paused", log: pausedLog, zone: "America/New_York" })).toBe("paused 3 Dec");
  });
  it("paused with nothing logged does not guess a day", () => {
    expect(statusLine({ running: false, statusWord: "Paused", log: [], zone: "UTC" })).toBe("paused");
    expect(statusLine({ running: false, statusWord: "Paused", log: undefined, zone: "UTC" })).toBe("paused");
  });
  it("an undone or an ad-level pause is not the campaign's pause", () => {
    const ad = [entry({ changes: [{ setting: "adStatus", label: "Paused an ad", to: "PAUSED" }] })];
    expect(statusLine({ running: false, statusWord: "Paused", log: ad, zone: "UTC" })).toBe("paused");
    expect(lastStatusChangeAt([entry({ undone: true, changes: pausedLog[0]!.changes })], "paused")).toBeUndefined();
  });
  it("running says since its start day, read as that calendar day in every zone", () => {
    expect(statusLine({ running: true, statusWord: "Running", startDate: "2026-11-20", zone: "Pacific/Auckland" })).toBe("running since 20 Nov");
    expect(statusLine({ running: true, statusWord: "Running", startDate: "2026-11-20", zone: "America/Los_Angeles" })).toBe("running since 20 Nov");
  });
  it("running with no start date and no log is just running", () => {
    expect(statusLine({ running: true, statusWord: "Running", zone: "UTC" })).toBe("running");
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
  it("an old action row with no subject still shows its status", () => {
    expect(actionRows(entry({ changes: [{ setting: "adStatus", label: "Turned on an ad", to: "ENABLED" }] }), () => undefined)).toEqual([{ label: "Status", value: "Running" }]);
  });
});
