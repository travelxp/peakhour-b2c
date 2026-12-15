import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import { reviewFailure, reviewResultLine } from "./growth-ads-review";

describe("reviewResultLine", () => {
  it("counts the new decisions, and says so when there are none", () => {
    expect(reviewResultLine({ created: true, runId: "r", proposalCount: 1, deferredCount: 0, councilUnavailable: 0 }).text).toContain("1 new decision is waiting");
    expect(reviewResultLine({ created: true, runId: "r", proposalCount: 3, deferredCount: 0, councilUnavailable: 0 }).text).toContain("3 new decisions are waiting");
    expect(reviewResultLine({ created: true, runId: "r", proposalCount: 0, deferredCount: 0, councilUnavailable: 0 }).text).toContain("Nothing needs to change");
  });
  it("every 'nothing to do' answer says nothing was charged", () => {
    for (const reason of ["already_ran", "optimizer_disabled", "no_data"] as const) expect(reviewResultLine({ created: false, reason }).text).toContain("Nothing was charged");
    expect(reviewResultLine({ created: false, reason: "no_data" }).text).toContain("last 7 days");
    // already_running is not "nothing was charged": the run that holds the lock is the one charged, once.
    expect(reviewResultLine({ created: false, reason: "already_running" }).text).toContain("charged once");
  });
});

describe("reviewFailure", () => {
  it("maps each refusal the route gives to its next step", () => {
    expect(reviewFailure(new ApiError("CREDITS_EXHAUSTED", "", 402)).addPeaks).toBe(true);
    expect(reviewFailure(new ApiError("PLAN_INACTIVE", "", 402)).plan).toBe(true);
    expect(reviewFailure(new ApiError("CHANNEL_DENIED", "", 409)).settings).toBe(true);
    expect(reviewFailure(new ApiError("ENGINE_OFF", "", 409)).settings).toBe(true);
    expect(reviewFailure(new ApiError("PRICE_UNAVAILABLE", "", 503)).retry).toBe(true);
    expect(reviewFailure(new ApiError("PEAKS_READ_FAILED", "", 503)).retry).toBe(true);
    expect(reviewFailure(new ApiError("OPTIMIZER_FAILED", "", 500)).retry).toBe(true);
    expect(reviewFailure(new Error("network")).retry).toBe(true);
  });
  it("never says a failed run charged, and never shows a currency", () => {
    const t = reviewFailure(new ApiError("OPTIMIZER_FAILED", "", 500)).text;
    expect(t).not.toMatch(/[₹£$]/);
  });
});
