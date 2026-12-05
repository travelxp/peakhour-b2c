import { describe, expect, it } from "vitest";
import { budgetStatus, growthLevelFor, growthStepAboveEarned, parseMoneyLimit, parsePeaksBudget, parseRuleLines } from "./autonomy-limits";

describe("parseMoneyLimit", () => {
  it("empty clears; a plain amount is read; thousands commas are fine", () => {
    expect(parseMoneyLimit("  ")).toEqual({ ok: true, value: null });
    expect(parseMoneyLimit("1,500.5")).toEqual({ ok: true, value: 1500.5 });
  });
  it("refuses three decimals, words, zero and a huge amount", () => {
    for (const bad of ["1.234", "abc", "0", "100000001", "-5"]) expect(parseMoneyLimit(bad).ok).toBe(false);
  });
});

describe("parsePeaksBudget", () => {
  it("is a whole number from 1; empty clears", () => {
    expect(parsePeaksBudget("2,000")).toEqual({ ok: true, value: 2000 });
    expect(parsePeaksBudget("")).toEqual({ ok: true, value: null });
    for (const bad of ["1.5", "0", "1000001", "x"]) expect(parsePeaksBudget(bad).ok).toBe(false);
  });
});

describe("parseRuleLines", () => {
  it("one rule a line, blanks and repeats dropped", () => {
    expect(parseRuleLines("A refund\n\n  A refund \nA delivery date", 10, 240)).toEqual({ ok: true, lines: ["A refund", "A delivery date"] });
  });
  it("refuses too many lines and a line that is too long", () => {
    expect(parseRuleLines("a\nb\nc", 2, 10).ok).toBe(false);
    expect(parseRuleLines("x".repeat(11), 2, 10).ok).toBe(false);
  });
});

describe("budgetStatus", () => {
  it("says no limit, used, or stopped", () => {
    expect(budgetStatus({ budget: null, used: null, reached: false })).toMatch(/^No limit/);
    expect(budgetStatus({ budget: 500, used: 120.4, reached: false })).toBe("It has used 120 of 500 Peaks this month.");
    expect(budgetStatus({ budget: 500, used: 500, reached: true })).toMatch(/has stopped/);
  });
});

describe("the Growth dial never goes above what was earned", () => {
  it("flags steps above the earned level", () => {
    expect(growthStepAboveEarned("ask", 0)).toBe(true);
    expect(growthStepAboveEarned("own", 1)).toBe(true);
    expect(growthStepAboveEarned("own", 2)).toBe(false);
    expect(growthStepAboveEarned("watch", 0)).toBe(false);
  });
  it("On its own is the earned level (2 or 3)", () => {
    expect(growthLevelFor("own", 3)).toBe(3);
    expect(growthLevelFor("own", 2)).toBe(2);
    expect(growthLevelFor("ask", 3)).toBe(1);
    expect(growthLevelFor("watch", 3)).toBe(0);
  });
});
