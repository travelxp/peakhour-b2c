import { describe, expect, it } from "vitest";
import { oldAdsTarget, withQuery } from "./growth-redirect";

describe("withQuery", () => {
  it("carries the query over", () => {
    expect(withQuery("/dashboard/growth/campaigns", { channel: "meta", adAccount: "act_1" })).toBe("/dashboard/growth/campaigns?channel=meta&adAccount=act_1");
  });
  it("keeps repeated keys and skips undefined and dropped ones", () => {
    expect(withQuery("/x", { a: ["1", "2"], b: undefined, c: "3" }, ["c"])).toBe("/x?a=1&a=2");
  });
  it("adds nothing when there is no query", () => {
    expect(withQuery("/x", {})).toBe("/x");
    expect(withQuery("/x", undefined)).toBe("/x");
  });
  it("appends to a target that already has a query", () => {
    expect(withQuery("/x?tab=a", { channel: "x" })).toBe("/x?tab=a&channel=x");
  });
});

describe("oldAdsTarget", () => {
  it("opens Campaigns and drops the old per-channel switches", () => {
    expect(oldAdsTarget("/dashboard/growth/campaigns", { channel: "meta", adAccount: "act_1", customer: "1" })).toBe("/dashboard/growth/campaigns");
  });
  it("keeps connect results", () => {
    expect(oldAdsTarget("/dashboard/growth/campaigns", { channel: "linkedin", integration: "connected", provider: "linkedin_ads" })).toBe("/dashboard/growth/campaigns?integration=connected&provider=linkedin_ads");
  });
  it("sends the old New campaign button to New campaign", () => {
    expect(oldAdsTarget("/dashboard/growth/campaigns", { new: "1" })).toBe("/dashboard/growth/campaigns/new");
  });
  it("keeps the channel on New campaign, and only there", () => {
    expect(oldAdsTarget("/dashboard/growth/campaigns", { channel: "google", new: "1", adAccount: "9" })).toBe("/dashboard/growth/campaigns/new?channel=google");
    expect(oldAdsTarget("/dashboard/growth/campaigns", { channel: "google" })).toBe("/dashboard/growth/campaigns");
  });
});
