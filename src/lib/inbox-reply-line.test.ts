import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setTeamTimeZone } from "./team-time-zone";
import {
  AUTO_OFFER_SNOOZE_MS,
  autoOfferKey,
  chooseReplyLine,
  istClock,
  istSince,
  needsWords,
  offerSnoozed,
  offersAutomaticAddress,
  snoozeOffer,
  waitedLabel,
  whoHolds,
  windowLeftShort,
  windowRunningOut,
} from "./inbox-reply-line";
import { clockLabel, dayLabel, groupByDay, previewTime } from "./inbox-view";

const NOW = Date.parse("2026-12-17T06:00:00.000Z"); // 11:30 am in India
const MIN = 60_000;

describe("times in the held zone (India time here); with none known the clock says UTC", () => {
  beforeEach(() => setTeamTimeZone("Asia/Kolkata"));
  afterEach(() => setTeamTimeZone(undefined));
  it("shows the clock in IST whatever the machine's zone", () => {
    expect(istClock("2026-12-17T05:34:00.000Z")).toBe("11:04 am");
    expect(istClock("2026-12-17T18:00:00.000Z")).toBe("11:30 pm");
    expect(istClock("not a time")).toBe("");
    expect(istClock(null)).toBe("");
  });
  it("names another day by its date, in IST", () => {
    expect(istSince("2026-12-17T05:34:00.000Z", NOW)).toBe("11:04 am");
    expect(istSince("2026-12-14T05:34:00.000Z", NOW)).toBe("14 Dec, 11:04 am");
    // 20:00 UTC on the 16th is 1:30 am on the 17th in India: the same day as now
    expect(istSince("2026-12-16T20:00:00.000Z", NOW)).toBe("1:30 am");
  });
  it("the conversation's own clock, day names and groups are in the business's zone; with none known there is no time (never UTC)", () => {
    expect(clockLabel("2026-12-17T05:34:00.000Z")).toBe("11:04 am");
    setTeamTimeZone(undefined);
    expect(clockLabel("2026-12-17T05:34:00.000Z")).toBe("");
    setTeamTimeZone("Asia/Kolkata");
    expect(dayLabel("2026-12-16T20:00:00.000Z", new Date(NOW))).toBe("Today");
    expect(previewTime("2026-12-16T20:00:00.000Z", new Date(NOW))).toBe("1:30 am");
    const g = groupByDay([{ timestamp: "2026-12-16T17:00:00.000Z" }, { timestamp: "2026-12-16T20:00:00.000Z" }], new Date(NOW));
    // 17:00 UTC is 10:30 pm on the 16th in India, 20:00 UTC is 1:30 am on the 17th
    expect(g.map((x) => x.label)).toEqual(["Yesterday", "Today"]);
  });
});

describe("the reply time line shows only in the last 2 hours", () => {
  const ends = (leftMs: number) => new Date(NOW + leftMs).toISOString();
  it("shows nothing with more than 2 hours left, and nothing once it is over", () => {
    expect(windowRunningOut(ends(2 * 60 * MIN + 1), NOW)).toBeNull();
    expect(windowRunningOut(ends(23 * 60 * MIN), NOW)).toBeNull();
    expect(windowRunningOut(ends(0), NOW)).toBeNull();
    expect(windowRunningOut(ends(-MIN), NOW)).toBeNull();
    expect(windowRunningOut(null, NOW)).toBeNull();
    expect(windowRunningOut("junk", NOW)).toBeNull();
  });
  it("names the time to reply by (IST) and the minutes left, rounding down", () => {
    setTeamTimeZone("Asia/Kolkata");
    try {
    expect(windowRunningOut(ends(38 * MIN + 30_000), NOW)).toEqual({ by: "12:08 pm", left: "38 minutes left." });
    expect(windowRunningOut(ends(MIN), NOW)).toEqual({ by: "11:31 am", left: "1 minute left." });
    expect(windowRunningOut(ends(30_000), NOW)!.left).toBe("under a minute left.");
    expect(windowRunningOut(ends(75 * MIN), NOW)!.left).toBe("1 hour 15 minutes left.");
    expect(windowRunningOut(ends(120 * MIN), NOW)!.left).toBe("2 hours left.");
    } finally {
      setTeamTimeZone(undefined);
    }
  });
  it("the list row's short form follows the same rule", () => {
    expect(windowLeftShort(ends(38 * MIN), NOW)).toBe("38m left");
    expect(windowLeftShort(ends(30_000), NOW)).toBe("<1m left");
    expect(windowRunningOut(ends(61 * MIN), NOW)!.left).toBe("1 hour 1 minute left.");
    expect(windowLeftShort(ends(3 * 60 * MIN), NOW)).toBeNull();
  });
});

describe("how long a customer has waited", () => {
  it.each([
    [0, "now"],
    [59_000, "now"],
    [42 * MIN, "42m"],
    [60 * MIN, "1h"],
    [140 * MIN, "2h 20m"],
    [26 * 60 * MIN, "1d 2h"],
    [48 * 60 * MIN, "2d"],
    [NaN, "now"],
  ])("%s ms reads %s", (ms, want) => expect(waitedLabel(ms)).toBe(want));
});

describe("which line shows: the most urgent first", () => {
  const none = { request: null, autoOffer: false, teach: false, windowRunningOut: false, who: "ai" } as const;
  it("an order request waiting beats everything", () => {
    expect(chooseReplyLine({ ...none, request: "waiting", autoOffer: true, teach: true, windowRunningOut: true, who: "me" })).toBe("request");
  });
  it("a failed or unconfirmed request is the next most urgent", () => {
    expect(chooseReplyLine({ ...none, request: "failed", autoOffer: true })).toBe("request_failed");
    expect(chooseReplyLine({ ...none, request: "unknown", teach: true })).toBe("request_unknown");
  });
  it("then the automatic-address offer, the save offer, the reply time, and only then who is replying", () => {
    expect(chooseReplyLine({ ...none, autoOffer: true, teach: true, windowRunningOut: true })).toBe("window");
    expect(chooseReplyLine({ ...none, autoOffer: true, teach: true })).toBe("auto_offer");
    expect(chooseReplyLine({ ...none, teach: true, windowRunningOut: true })).toBe("window");
    expect(chooseReplyLine({ ...none, teach: true })).toBe("teach");
    expect(chooseReplyLine({ ...none, windowRunningOut: true, who: "team" })).toBe("window");
    expect(chooseReplyLine({ ...none, who: "team" })).toBe("team");
    expect(chooseReplyLine({ ...none, who: "me" })).toBe("me");
    expect(chooseReplyLine(none)).toBe("ai");
  });
});

describe("who holds the conversation", () => {
  it("the assistant while the thread is active", () => {
    expect(whoHolds({ status: "active" }, "u1").who).toBe("ai");
  });
  it("a named person once taken over: you, or a teammate", () => {
    expect(whoHolds({ status: "escalated", escalatedBy: "u1" }, "u1")).toEqual({ who: "me", by: "u1", mine: true });
    expect(whoHolds({ status: "escalated", escalatedBy: "u2" }, "u1")).toEqual({ who: "me", by: "u2", mine: false });
  });
  it("the team when the assistant handed it over and nobody picked it up, and never 'you' on an api that does not say who", () => {
    expect(whoHolds({ status: "escalated", escalatedBy: null }, "u1").who).toBe("team");
    expect(whoHolds({ status: "escalated" }, "u1")).toEqual({ who: "person", by: null, mine: false }); // an api that does not say who
  });
  it("the needs line says what the assistant noted, else 'a reply'", () => {
    expect(needsWords("  bulk price\nfor 12 ")).toBe("bulk price for 12");
    expect(needsWords(null)).toBe("a reply");
    expect(needsWords("   ")).toBe("a reply");
  });
});

describe("the offer to make address changes automatic", () => {
  const ok = { kind: "address", channel: "whatsapp", decision: "once", admin: true, settingOn: false as boolean | null, snoozed: false };
  it("follows an Allow of an address for an owner or admin when the switch is off", () => {
    expect(offersAutomaticAddress(ok)).toBe(true);
  });
  it.each([
    ["a cancel (always asks)", { kind: "cancel" }],
    ["a refund (always asks)", { kind: "refund" }],
    ["a website request (always waits)", { channel: "storefront" }],
    ["a Decline", { decision: "decline" }],
    ["an editor (the setting is not theirs)", { admin: false }],
    ["a switch already on", { settingOn: true }],
    ["a switch not yet read", { settingOn: null }],
    ["Not now within 30 days", { snoozed: true }],
  ])("never after %s", (_n, over) => expect(offersAutomaticAddress({ ...ok, ...over })).toBe(false));

  const mem = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  };
  it("Not now hides it for 30 days, per business, and then it returns", () => {
    const st = mem();
    expect(offerSnoozed(st, "b1", NOW)).toBe(false);
    snoozeOffer(st, "b1", NOW);
    expect(offerSnoozed(st, "b1", NOW + AUTO_OFFER_SNOOZE_MS - 1)).toBe(true);
    expect(offerSnoozed(st, "b1", NOW + AUTO_OFFER_SNOOZE_MS)).toBe(false);
    expect(offerSnoozed(st, "b2", NOW)).toBe(false);
    expect(autoOfferKey("b1")).not.toBe(autoOfferKey("b2"));
  });
  it("storage that is missing or throws never hides the offer and never throws", () => {
    expect(offerSnoozed(null, "b1", NOW)).toBe(false);
    const bad = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
    expect(offerSnoozed(bad, "b1", NOW)).toBe(false);
    expect(() => snoozeOffer(bad, "b1", NOW)).not.toThrow();
    expect(() => snoozeOffer(null, "b1", NOW)).not.toThrow();
  });
});
