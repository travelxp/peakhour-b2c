// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { heldLinePrice } from "@/lib/billing-terms";
import { approvalClosed, approvalDone, approvalReturned, approvalReturnedByRedirect, approvalStarted, awaitingProvider, RETURN_HOLDS_MS } from "@/lib/price-approval-return";
import { cancelAvoids, changeLines, peaksChange } from "@/lib/price-change";

const NOW = 1_800_000_000_000;
beforeEach(() => window.sessionStorage.clear());

describe("the lines under today's price", () => {
  it("are the api's, one to a line", () => {
    expect(changeLines({ changesText: "New in your plan: A.\nNo longer in your plan: B.", newFeatures: ["Z"] })).toEqual(["New in your plan: A.", "No longer in your plan: B."]);
  });
  it("★an empty changesText means none: never the drawn line beside or instead of it", () => {
    expect(changeLines({ changesText: "", newFeatures: ["Smart Markdowns"] })).toEqual([]);
  });
  it("an older api without the field gets the drawn line", () => {
    expect(changeLines({ newFeatures: ["Smart Markdowns", "short videos"] })).toEqual(["New in your plan: Smart Markdowns, short videos."]);
    expect(changeLines({ newFeatures: [] })).toEqual([]);
  });
});

describe("when cancelling is how a change is avoided", () => {
  const base = { needsApproval: false, state: "told" as const, removedFeatures: [] as string[], fromPeaks: null, toPeaks: null };
  it("something taken away, with nothing to withhold", () => {
    expect(cancelAvoids({ ...base, removedFeatures: ["A"] })).toBe(true);
    expect(cancelAvoids({ ...base, fromPeaks: 10000, toPeaks: 8000 })).toBe(true);
  });
  it("not for a plain change, one to approve, or one approved", () => {
    expect(cancelAvoids(base)).toBe(false);
    expect(cancelAvoids({ ...base, removedFeatures: ["A"], needsApproval: true, state: "needs_approval" })).toBe(false);
    expect(cancelAvoids({ ...base, removedFeatures: ["A"], state: "approved" })).toBe(false);
  });
  it("Peaks are a change only when both figures are told", () => {
    expect(peaksChange({ fromPeaks: 10, toPeaks: null })).toBeNull();
    expect(peaksChange({})).toBeNull();
  });
});

describe("where this tab is with an approval", () => {
  it("★starting is not waiting: only coming back from the provider is", () => {
    approvalStarted("m1", NOW);
    expect(awaitingProvider("m1", NOW)).toBe(false);
    approvalReturned("m1", NOW);
    expect(awaitingProvider("m1", NOW)).toBe(true);
    expect(awaitingProvider("other", NOW)).toBe(false);
  });
  it("closing the window unfinished forgets it; closing after finishing does not", () => {
    approvalStarted("m1", NOW);
    approvalClosed("m1", NOW);
    expect(approvalReturnedByRedirect(NOW)).toBe(false);
    approvalReturned("m1", NOW);
    approvalClosed("m1", NOW);
    expect(awaitingProvider("m1", NOW)).toBe(true);
  });
  it("a redirect back marks the one that was started, and says so", () => {
    expect(approvalReturnedByRedirect(NOW)).toBe(false);
    approvalStarted("m1", NOW);
    expect(approvalReturnedByRedirect(NOW + 1000)).toBe(true);
    expect(awaitingProvider("m1", NOW + 1000)).toBe(true);
  });
  it("is dropped once approved, and does not hold for ever", () => {
    approvalReturned("m1", NOW);
    expect(awaitingProvider("m1", NOW + RETURN_HOLDS_MS)).toBe(false);
    approvalDone("m1", NOW);
    expect(awaitingProvider("m1", NOW)).toBe(false);
  });
});

describe("what the business pays for the plan it holds", () => {
  const line = (o: Partial<{ tier: string; interval: string; amount: number | null; currency: string; endsAt: string }>) => ({ tier: "suite", interval: "month", amount: 4999, currency: "INR", ...o });
  it("is the summary's line on that term", () => {
    expect(heldLinePrice({ products: [line({ interval: "year", amount: 1 }), line({})] }, "suite", "monthly")).toEqual({ amount: 4999, currency: "INR" });
  });
  it("is the ending line's while its replacement waits", () => {
    expect(heldLinePrice({ products: [line({ amount: 5499 }), line({ endsAt: "2027-01-22" })] }, "suite", "monthly")?.amount).toBe(4999);
  });
  it("★is unknown, never 0 or another plan's, when the summary does not say", () => {
    expect(heldLinePrice(undefined, "suite", "monthly")).toBeNull();
    expect(heldLinePrice({ products: [line({ tier: "agency" })] }, "suite", "monthly")).toBeNull();
    expect(heldLinePrice({ products: [line({ amount: null })] }, "suite", "monthly")).toBeNull();
  });
});
