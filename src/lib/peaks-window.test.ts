import { describe, expect, it } from "vitest";
import { basedOn, chartPoints, dateLabel, peaksWindowOf, rangeLabel, useDelta, windowPace, type PeaksWindowBlock, type PeaksWindowData } from "./peaks-window";

const block = (from: string, perDay: number[], total = perDay.reduce((s, n) => s + n, 0)): PeaksWindowBlock => {
  const start = Date.parse(`${from}T00:00:00Z`);
  const days = perDay.map((peaks, i) => ({ date: new Date(start + i * 86_400_000).toISOString().slice(0, 10), peaks }));
  return { from, to: days[days.length - 1]!.date, days, total, byPillar: [] };
};
const data = (cur: PeaksWindowBlock, prior: PeaksWindowBlock | null, historyFrom: string | null = "2026-01-01"): PeaksWindowData => ({ timeZone: "Asia/Kolkata", current: cur, prior, historyFrom });

describe("the Peaks window", () => {
  it("'today' is the business's day: at 02:00 in Kolkata the window ends today there, not on the UTC day", () => {
    const now = new Date("2026-12-01T20:30:00Z"); // 02:00 on 2 Dec in Kolkata
    const w = peaksWindowOf(new URLSearchParams(), now, "Asia/Kolkata");
    expect(w.to).toBe("2026-12-02");
    expect(w.days).toBe(28);
    expect(peaksWindowOf(new URLSearchParams(), now, "UTC").to).toBe("2026-12-01");
  });

  it("writes a range the way the prototype does", () => {
    expect(rangeLabel("2026-11-03", "2026-11-30")).toBe("3–30 Nov");
    expect(rangeLabel("2026-10-28", "2026-11-30")).toBe("28 Oct–30 Nov");
    expect(rangeLabel("2026-11-30", "2026-11-30")).toBe("30 Nov");
    expect(dateLabel("2026-12-31T20:00:00Z", "Asia/Kolkata")).toBe("1 Jan");
  });
});

describe("change against the window before", () => {
  it("says up or down by how much, in whole percent", () => {
    expect(useDelta(data(block("2026-11-03", [112]), block("2026-10-06", [100])))).toEqual({ value: "up 12%", up: true });
    expect(useDelta(data(block("2026-11-03", [88]), block("2026-10-06", [100])))).toEqual({ value: "down 12%", up: false });
  });
  it("says nothing without compare, with a prior of nothing, or when the record starts after the prior began (a false drop)", () => {
    expect(useDelta(data(block("2026-11-03", [50]), null))).toBeNull();
    expect(useDelta(data(block("2026-11-03", [50]), block("2026-10-06", [0])))).toBeNull();
    expect(useDelta(data(block("2026-11-03", [50]), block("2026-10-06", [10]), "2026-10-20"))).toBeNull();
    expect(useDelta(undefined)).toBeNull();
  });
});

describe("At this pace", () => {
  const NOW = Date.parse("2026-12-10T00:00:00Z");
  const reset = "2027-01-01T00:00:00Z";
  it("lasts the month when what is left covers the days to the reset, and says the monthly figure to the nearest 5", () => {
    const p = windowPace({ total: 6580, days: 28, remaining: 18_420, resetAt: reset, now: NOW, basedOn: "the last 28 days" });
    expect(p).toEqual({ value: "Lasts the month", line: "about 7,050 a month, based on the last 28 days" });
  });
  it("says when it will run out, and when the reset is, if the pace is faster than what is left", () => {
    const p = windowPace({ total: 28_000, days: 28, remaining: 5_000, resetAt: reset, now: NOW, basedOn: "the last 28 days", resetLabel: "1 Jan" });
    expect(p?.value).toBe("Runs out in about 5 days");
    expect(p?.line).toContain("They reset on 1 Jan");
  });
  it("no use is no problem, and an empty window is not a pace", () => {
    expect(windowPace({ total: 0, days: 28, remaining: 100, resetAt: reset, now: NOW, basedOn: "the last 28 days" })?.line).toBe("no Peaks used in the last 28 days");
    expect(windowPace({ total: 10, days: 0, remaining: 100, now: NOW, basedOn: "x" })).toBeNull();
    expect(basedOn({ window: "custom", days: 12 })).toBe("these 12 days");
  });
});

describe("the chart", () => {
  it("is by day for a short window and by week for a long one, with the prior window lined up by position", () => {
    const short = chartPoints(data(block("2026-11-03", [1, 2, 3]), block("2026-10-31", [4, 5, 6])));
    expect(short.by).toBe("day");
    expect(short.points.map((p) => [p.value, p.prior])).toEqual([[1, 4], [2, 5], [3, 6]]);
    const cur = Array.from({ length: 28 }, () => 10);
    const pri = Array.from({ length: 28 }, () => 20);
    const long = chartPoints(data(block("2026-11-03", cur), block("2026-10-06", pri)));
    expect(long.by).toBe("week");
    expect(long.points).toHaveLength(4);
    expect(long.points[0]).toMatchObject({ value: 70, prior: 140 });
  });
  it("draws no prior line where the record does not reach back that far", () => {
    const c = chartPoints(data(block("2026-11-03", [1, 2]), block("2026-10-31", [4, 5]), "2026-11-01"));
    expect(c.points.every((p) => p.prior === undefined)).toBe(true);
  });
});
