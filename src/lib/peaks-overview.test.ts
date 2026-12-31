import { describe, expect, it } from "vitest";
import { paceOf, peaksByPillar, weeklyPeaks } from "./peaks-overview";
import type { ChargeLine } from "./charge-record";

const day = (d: string) => `2026-12-${d}T00:00:00.000Z`;
const fmt = () => "1 Jan";

describe("paceOf", () => {
  it("says nothing in the first two days", () => {
    expect(paceOf({ used: 100, remaining: 900, windowStartAt: day("01"), resetAt: day("31") }, new Date(day("02")).getTime(), fmt)).toBeNull();
  });
  it("warns with a day count when use would pass the allowance", () => {
    const p = paceOf({ used: 600, remaining: 400, windowStartAt: day("01"), resetAt: day("31") }, new Date(day("11")).getTime(), fmt);
    expect(p?.tone).toBe("bad");
    expect(p?.line).toMatch(/run out in about 6 days/);
  });
  it("is calm when on pace", () => {
    const p = paceOf({ used: 100, remaining: 900, windowStartAt: day("01"), resetAt: day("31") }, new Date(day("11")).getTime(), fmt);
    expect(p?.tone).toBe("good");
  });
});

describe("peaksByPillar", () => {
  const line = (task: string, credits: number, kind: ChargeLine["kind"] = "charge"): ChargeLine => ({ id: task + credits, at: day("05"), task, credits, kind, status: kind === "refund" ? "refund" : "charged" });
  it("sums by the rate card's pillar, refunds subtract, unknown tasks are Other", () => {
    const out = peaksByPillar([line("Draft post", 10), line("Draft post", 5), line("Draft post", -5, "refund"), line("Mystery", 3)], [{ label: "Draft post", pillar: "content" }]);
    expect(out).toEqual([{ pillar: "content", label: "Content", peaks: 10 }, { pillar: "other", label: "Other", peaks: 3 }]);
  });
});

describe("peaksByPillar and bonus lines", () => {
  it("leaves bonus lines out: Peaks added or taken back by an offer are not use", () => {
    const at = (credits: number, kind: ChargeLine["kind"]): ChargeLine => ({ id: kind + credits, at: day("05"), task: "Mystery", credits, kind, status: kind === "bonus" ? "added" : "charged" });
    expect(peaksByPillar([at(30, "charge"), at(-500, "bonus")], [])).toEqual([{ pillar: "other", label: "Other", peaks: 30 }]);
  });
});

describe("weeklyPeaks", () => {
  it("buckets days into weeks ending on the last day", () => {
    const days = Array.from({ length: 14 }, (_, i) => ({ date: `2026-12-${String(i + 1).padStart(2, "0")}`, peaks: 1 }));
    expect(weeklyPeaks(days)).toEqual([{ date: "2026-12-01", value: 7 }, { date: "2026-12-08", value: 7 }]);
  });
  it("a short first bucket is kept", () => {
    const days = Array.from({ length: 10 }, (_, i) => ({ date: `2026-12-${String(i + 1).padStart(2, "0")}`, peaks: 2 }));
    expect(weeklyPeaks(days).map((w) => w.value)).toEqual([6, 14]);
  });
});
