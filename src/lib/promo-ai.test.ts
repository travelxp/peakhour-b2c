import { describe, expect, it } from "vitest";
import { alternativeGroups, nextLine, NOT_ENOUGH_HISTORY, barWidths, clashHeadline, expectedLine, hourInZone, hourLabel, promoTag, starterStateLabel, startersLine, windowProblem } from "./promo-ai";

describe("expected orders", () => {
  it("shows the api's range, and its own words when the history is too thin; never a number it did not give", () => {
    expect(expectedLine({ low: 13, high: 20 }, "")).toBe("13 to 20");
    expect(expectedLine({ low: 4, high: 4 }, "")).toBe("4");
    expect(expectedLine(null, NOT_ENOUGH_HISTORY)).toBe("Not enough history yet to estimate orders");
    expect(expectedLine(null, "")).toBe(NOT_ENOUGH_HISTORY);
  });
});

describe("sending hours", () => {
  it("accepts 9 am to 9 pm and anything inside 8 am to 10 pm", () => {
    expect(windowProblem(9, 21)).toBeNull();
    expect(windowProblem(8, 22)).toBeNull();
    expect(windowProblem(10, 12)).toBeNull();
  });
  it("refuses outside 8 am to 10 pm, under two hours, and part hours", () => {
    expect(windowProblem(7, 21)).toMatch(/8 am and 10 pm/);
    expect(windowProblem(9, 23)).toMatch(/8 am and 10 pm/);
    expect(windowProblem(10, 11)).toMatch(/at least 2 hours/);
    expect(windowProblem(9.5, 21)).toMatch(/whole hours/);
  });
  it("words the hours", () => {
    expect([hourLabel(0), hourLabel(9), hourLabel(12), hourLabel(21), hourLabel(19.5)]).toEqual(["12 am", "9 am", "12 pm", "9 pm", "7:30 pm"]);
  });
});

describe("read times and clashes", () => {
  it("scales the bars to the busiest band", () => {
    expect(barWidths([{ pct: 14 }, { pct: 54 }, { pct: 27 }])).toEqual([26, 100, 50]);
    expect(barWidths([])).toEqual([]);
    expect(barWidths([{ pct: 0 }])).toEqual([0]);
  });
  it("says who is left out and why, cart reminders first", () => {
    expect(clashHeadline({ overLimit: 0, cartReminder: 0 }, 3)).toBe("");
    const t = clashHeadline({ overLimit: 2, cartReminder: 31 }, 3);
    expect(t.indexOf("cart reminder")).toBeLessThan(t.indexOf("your limit"));
    expect(t).toMatch(/31 shoppers have a cart reminder/);
    expect(t).toMatch(/2 shoppers have already had a message in the last 3 days/);
  });
});

describe("tags and starters", () => {
  it("tags a suggestion's promo and a written-from-nothing one as own", () => {
    expect(promoTag({ suggestion: { id: "s1", kind: "holiday", angle: "deadline" }, sendHour: 19 })).toEqual({ suggestionId: "s1", kind: "holiday", angle: "deadline", sendHour: 19 });
    expect(promoTag({ suggestion: null, sendHour: 11 })).toEqual({ kind: "own", angle: "news", sendHour: 11 });
  });
  it("reads the hour in the store's zone", () => {
    expect(hourInZone("2026-12-11T14:00:00Z", "Asia/Kolkata")).toBe(19);
    expect(hourInZone("garbage", "UTC")).toBe(0);
  });
  it("names where each starter stands", () => {
    expect(starterStateLabel("APPROVED").tone).toBe("ok");
    expect(starterStateLabel("PENDING").tone).toBe("wait");
    expect(starterStateLabel("REJECTED").tone).toBe("bad");
    expect(starterStateLabel(null).tone).toBe("none");
    expect(startersLine([{ status: "APPROVED" }, { status: "PENDING" }, { status: null }, { status: "APPROVED" }])).toBe("2 of 4 approved by Meta");
  });
});

describe("alternatives and the next holiday", () => {
  it("offers up to three other groups, never the chosen kind again", () => {
    expect(alternativeGroups({ kind: "purchased_recent", days: 90 }).map((a) => a.kind)).toEqual(["all_opted_in", "lapsed_buyers"]);
    expect(alternativeGroups({ kind: "bought_product", sourceProductId: "1" })).toHaveLength(3);
  });
  it("says when the next holiday's ideas open, or nothing", () => {
    expect(nextLine({ name: "Pongal", date: "2027-01-14", opensOn: "2026-12-31", daysUntil: 44 }, (d) => d)).toBe("Next: Pongal (2027-01-14). Ideas for it open on 2026-12-31.");
    expect(nextLine(null, (d) => d)).toBe("");
  });
});
