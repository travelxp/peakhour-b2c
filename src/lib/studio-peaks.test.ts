import { describe, expect, it } from "vitest";
import { shownPeaks, shownPeaksUp } from "@/lib/studio-peaks";

describe("how a Studio price is shown", () => {
  it("a plain price rounds to the nearest 5, never below 5, and free stays 0", () => {
    expect(shownPeaks(0)).toBe("0");
    expect(shownPeaks(1)).toBe("5");
    expect(shownPeaks(52)).toBe("50");
    expect(shownPeaks(53)).toBe("55");
  });
  it("a ceiling or a need rounds UP to the next 5, so it is never below the real figure", () => {
    expect(shownPeaksUp(0)).toBe("0");
    expect(shownPeaksUp(1)).toBe("5");
    expect(shownPeaksUp(52)).toBe("55");
    expect(shownPeaksUp(55)).toBe("55");
    for (const n of [3, 51, 56, 102, 1234]) expect(Number(shownPeaksUp(n).replace(/,/g, ""))).toBeGreaterThanOrEqual(n);
  });
});
