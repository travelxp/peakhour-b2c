import { describe, expect, it } from "vitest";
import { costPerResult, matrixCell, usedIn } from "./audience-matrix";
import type { AudienceChannel } from "@/lib/api/audiences";

const ch = (o: Partial<AudienceChannel>): AudienceChannel => ({ platform: "linkedin", stale: false, rematerialisable: true, reachSupported: true, reachValue: 48000, belowFloor: false, droppedAttributes: 0, ...o });

describe("audience matrix", () => {
  it("shows the size the channel reported", () => {
    expect(matrixCell({ channels: [ch({})] }, ["linkedin"])).toEqual({ text: "48,000", tone: "ok" });
  });
  it("says a channel nobody asked about is not asked yet, never zero", () => {
    expect(matrixCell({ channels: [] }, ["google", "google_ads"])).toEqual({ text: "Not asked yet", tone: "med" });
  });
  it("says why there is no size", () => {
    expect(matrixCell({ channels: [ch({ platform: "x", reachSupported: false, reachValue: undefined })] }, ["x"]).text).toBe("No size from X");
    expect(matrixCell({ channels: [ch({ belowFloor: true, reachValue: undefined, reachSupported: false })] }, ["linkedin"]).text).toMatch(/too small/i);
  });
  it("marks an out-of-date size in words", () => {
    expect(matrixCell({ channels: [ch({ stale: true })] }, ["linkedin"])).toEqual({ text: "48,000 · out of date", tone: "high" });
  });
  it("gives a cost per result only when it has spend and conversions", () => {
    const outcome = { campaignIds: ["a", "b"], impressions: 1, clicks: 1, conversions: 4, spend: 100, currency: "USD", syncedAt: "2026-01-01" };
    expect(costPerResult({ outcome })).toMatch(/25(\.00)? \/ result/);
    expect(costPerResult({ outcome: { ...outcome, conversions: 0 } })).toBeNull();
    expect(costPerResult({ outcome: undefined })).toBeNull();
    expect(usedIn({ outcome, status: "applied" })).toBe("2 campaigns");
    expect(usedIn({ outcome: undefined, status: "applied" })).toBe("On a campaign");
    expect(usedIn({ outcome: undefined, status: "proposed" })).toBe("Not used");
  });
});
