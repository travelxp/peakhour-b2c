import { describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { ApiError } from "@/lib/api";
import { adNameFromCache, isPausedMeanwhile, refreshAfterPausedMeanwhile } from "./ad-status-crossed";

describe("★2026-12-23 round 16: a pause that crossed a turn-on reads the campaign again", () => {
  it("both codes refresh the detail, the Changes and the ad lists; any other error refreshes nothing", () => {
    const qc = new QueryClient();
    const spy = vi.spyOn(qc, "invalidateQueries");
    for (const code of ["PAUSED_MEANWHILE", "PAUSED_MEANWHILE_REPAUSE_FAILED"]) {
      spy.mockClear();
      expect(refreshAfterPausedMeanwhile(qc, new ApiError(code, "x", 409))).toBe(true);
      expect(spy.mock.calls.map((c) => (c[0] as { queryKey: string[] }).queryKey[0]).sort()).toEqual(["growth-campaign-adset-ads", "growth-campaign-changes", "growth-campaign-detail"]);
    }
    spy.mockClear();
    expect(refreshAfterPausedMeanwhile(qc, new ApiError("BUSY", "x", 409))).toBe(false);
    expect(isPausedMeanwhile(new Error("x"))).toBe(false);
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("★2026-12-23 round 16: an ad's name from the cache is this business's only", () => {
  it("reads this business's ad sets' ads, never another business's, and never a placeholder", () => {
    const qc = new QueryClient();
    qc.setQueryData(["growth-campaign-adset-ads", "B1", "act", "s1"], [{ id: "a1", name: "Hamper ad" }, { id: "a2", name: "Ad", unnamed: true }]);
    qc.setQueryData(["growth-campaign-adset-ads", "B2", "act", "s9"], [{ id: "a3", name: "Other business ad" }]);
    expect(adNameFromCache(qc, "B1", "a1")).toBe("Hamper ad");
    expect(adNameFromCache(qc, "B1", "a3")).toBeUndefined();
    expect(adNameFromCache(qc, "B1", "a2")).toBeUndefined();
  });
});
