import { describe, expect, it } from "vitest";
import { endedWithin, marginWords, offerPaths, otherDiscounts, runDaysWords, type IdeaCheck, type RunningOffer } from "./commerce-offers";
import { COMMERCE_WINDOW_DAYS } from "@/lib/commerce-window";

const check = (over: Partial<IdeaCheck> = {}): IdeaCheck => ({ depthPercent: 15, money: null, spendLimitMinor: null, conflicts: { state: "checked", items: [], more: 0 }, blocked: null, ...over });

describe("marginWords", () => {
  it("says above or under the floor, in the design's words", () => {
    expect(marginWords({ marginPct: 36, floorPct: 35 })).toBe("Margin after the discount 36%, above your 35% floor");
    expect(marginWords({ marginPct: 29.41, floorPct: 15 })).toBe("Margin after the discount 29.4%, above your 15% floor");
    expect(marginWords({ marginPct: 12, floorPct: 15, belowFloor: true })).toBe("Margin after the discount 12%, under your 15% floor. Approve would refuse it");
  });
  it("says before payment fees when none were taken out", () => {
    expect(marginWords({ marginPct: 36, floorPct: 35 }, true)).toBe("Margin after the discount 36%, above your 35% floor, before payment fees");
  });
  it("says nothing when there is no figure, never a made-up margin", () => {
    expect(marginWords(null)).toBeNull();
    expect(marginWords({ marginPct: Number.NaN, floorPct: 15 })).toBeNull();
  });
});

describe("otherDiscounts", () => {
  it("is checking while it loads and failed when the read failed: neither is 'no clash'", () => {
    expect(otherDiscounts({ isPending: true, isError: false, data: undefined })).toMatchObject({ state: "checking", pill: null });
    const failed = otherDiscounts({ isPending: false, isError: true, data: undefined });
    expect(failed).toMatchObject({ state: "failed", pill: "Not checked" });
    expect(failed.text).not.toMatch(/none|no clash/i);
  });
  it("a store read that could not finish is not checked, never none", () => {
    expect(otherDiscounts({ isPending: false, isError: false, data: check({ conflicts: { state: "not_checked" } }) })).toMatchObject({ state: "not_checked", pill: "Not checked" });
  });
  it("none in the store: No clash with the design's line", () => {
    expect(otherDiscounts({ isPending: false, isError: false, data: check() })).toMatchObject({ state: "none", tone: "ok", pill: "No clash" });
  });
  it("an overlap names the discounts, counts the rest, and says Shopify applies the better one", () => {
    const r = otherDiscounts({ isPending: false, isError: false, data: check({ conflicts: { state: "checked", items: [{ title: "Winter sale", method: "automatic", combines: false }, { title: "Spring", method: "code", combines: false }], more: 3 } }) });
    expect(r).toMatchObject({ state: "overlap", pill: "Overlaps" });
    expect(r.text).toContain('"Winter sale" and "Spring" and 3 more');
    expect(r.text).toContain("applies the better of the two");
  });
  it("a discount that can stack says the two are checked together", () => {
    const r = otherDiscounts({ isPending: false, isError: false, data: check({ conflicts: { state: "checked", items: [{ title: "Stack", method: "automatic", combines: true }], more: 0 } }) });
    expect(r.text).toContain("can stack with it");
  });
  it("a block is a clash, without the api's 'Nothing was saved'", () => {
    const r = otherDiscounts({ isPending: false, isError: false, data: check({ blocked: 'Your Shopify discount "X" combines. That leaves about 9% margin. Nothing was saved.' }) });
    expect(r).toMatchObject({ state: "clash", tone: "crit", pill: "Clash" });
    expect(r.text).not.toContain("Nothing was saved");
    expect(r.text).toContain("Approve waits until you stop one of them");
  });
});

describe("runDaysWords", () => {
  it("names the day it starts and the day it ends: 7 days from 8:00 on the 9th end 8:00 on the 16th", () => {
    const en = runDaysWords(new Date("2026-12-09T08:00:00Z"), 168, "UTC");
    expect(en).toMatch(/9.*16/);
    expect(en).toMatch(/Dec|12/);
  });
  it("names both months across a month end, and is null for an unknown length", () => {
    expect(runDaysWords(new Date("2026-12-29T08:00:00Z"), 168, "UTC")).toMatch(/29.*5/);
    expect(runDaysWords(new Date(), null, null)).toBeNull();
    expect(runDaysWords(new Date(), 0, null)).toBeNull();
  });
  it("follows the person's locale: day first in en-GB, month first in en-US", () => {
    const d = new Date("2026-12-09T08:00:00Z");
    expect(runDaysWords(d, 168, "UTC", "en-GB")).toMatch(/^9.*16 Dec/);
    expect(runDaysWords(d, 168, "UTC", "en-US")).toMatch(/^Dec 9.*16/);
  });
  it("a zone the browser does not know falls back instead of throwing", () => {
    // ★a zone the browser does not know, or none, is no days (never the browser's own zone)
    expect(runDaysWords(new Date("2026-12-09T08:00:00Z"), 24, "Not/AZone")).toBeNull();
    expect(runDaysWords(new Date("2026-12-09T08:00:00Z"), 24, null)).toBeNull();
  });
});

describe("endedWithin: the last 30 days, with the rest one press away", () => {
  const offer = (endsAt: string | null) => ({ campaignId: endsAt ?? "none", endsAt }) as unknown as RunningOffer;
  const now = new Date("2026-12-21T00:00:00Z");
  it("keeps offers that ended inside the window and offers with no known end, and drops older ones", () => {
    const kept = endedWithin([offer("2026-12-20T00:00:00Z"), offer("2026-11-22T00:00:00Z"), offer("2026-10-01T00:00:00Z"), offer(null)], COMMERCE_WINDOW_DAYS, now);
    expect(kept.map((o) => o.campaignId)).toEqual(["2026-12-20T00:00:00Z", "2026-11-22T00:00:00Z", "none"]);
  });
  it("the window is 30 days", () => {
    expect(COMMERCE_WINDOW_DAYS).toBe(30);
  });
});

describe("offerPaths.check", () => {
  it("names the idea and, when one is being tried, the depth", () => {
    expect(offerPaths.check("a/b")).toBe("/v1/commerce/offers/a%2Fb/check");
    expect(offerPaths.check("r1", 12)).toBe("/v1/commerce/offers/r1/check?depth=12");
  });
});
