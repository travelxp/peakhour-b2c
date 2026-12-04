import { describe, expect, it } from "vitest";
import { CHANNEL_SETTINGS_SPEC, SETTINGS_CHANNEL_ORDER, lockedWayOut, retiredOptionsOffered, settingsChannelForApp, specRows } from "./channel-settings-spec";

describe("channel settings spec", () => {
  it("covers Instagram and Facebook, Google, LinkedIn, X and TikTok, in that order", () => {
    expect([...SETTINGS_CHANNEL_ORDER]).toEqual(["meta", "google", "linkedin", "x", "tiktok"]);
    expect(CHANNEL_SETTINGS_SPEC.meta.label).toBe("Instagram and Facebook");
  });
  it("never offers a retired option (rule E14)", () => {
    expect(retiredOptionsOffered()).toEqual([]);
  });
  it("shows Google Search language targeting as not offered, with the reason", () => {
    const row = specRows("google").find((r) => r.key === "languages")!;
    expect(row.availability).toBe("not_offered");
    expect(row.reason).toMatch(/retired/i);
  });
  it("offers no Instagram Explore placement and no detailed-targeting exclusion on Meta", () => {
    const text = JSON.stringify(specRows("meta")).toLowerCase();
    expect(text).not.toContain("explore");
    expect(text).not.toMatch(/exclude (interests|detailed)/);
    expect(specRows("meta").find((r) => r.key === "detailed_targeting")!.also).toMatch(/no longer allows excluding/i);
  });
  it("keeps every row key unique within a channel and flags the locked ones", () => {
    for (const k of SETTINGS_CHANNEL_ORDER) {
      const keys = specRows(k).map((r) => `${r.key}`);
      expect(new Set(keys).size).toBe(keys.length);
    }
    expect(specRows("meta").find((r) => r.key === "objective")!.flags).toContain("locked");
    expect(specRows("meta").find((r) => r.key === "optimise_for")!.flags).toContain("learning");
    expect(specRows("tiktok").find((r) => r.key === "bid")!.flags).toContain("check");
  });
  it("marks TikTok as not available yet and the others available", () => {
    expect(CHANNEL_SETTINGS_SPEC.tiktok.available).toBe(false);
    expect(CHANNEL_SETTINGS_SPEC.meta.available && CHANNEL_SETTINGS_SPEC.google.available && CHANNEL_SETTINGS_SPEC.linkedin.available && CHANNEL_SETTINGS_SPEC.x.available).toBe(true);
  });
  it("maps apps to the channel they are created on", () => {
    expect(settingsChannelForApp("instagram")).toBe("meta");
    expect(settingsChannelForApp("facebook")).toBe("meta");
    expect(settingsChannelForApp("google_shopping")).toBe("google");
    expect(settingsChannelForApp("linkedin")).toBe("linkedin");
    expect(settingsChannelForApp("nope")).toBeNull();
  });
  it("tells the merchant the way out of a locked setting", () => {
    expect(lockedWayOut()).toMatch(/new campaign/i);
  });
  it("never uses the retired names", () => {
    const text = JSON.stringify(CHANNEL_SETTINGS_SPEC);
    expect(text).not.toMatch(/guardrail|kill switch|ship it/i);
    // Google's own "audience signals" is a channel term; the retired name is the capitalised page name.
    expect(text).not.toMatch(/Signals/);
  });
});
