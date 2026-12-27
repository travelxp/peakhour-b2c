import { describe, it, expect } from "vitest";
import { attributionReasonLabel, clickCaptureLine, tagWord, trackingChannelLabel } from "./tracking-copy";

describe("tracking wording", () => {
  it("names the apps, never the company, and passes an unknown key through", () => {
    expect(trackingChannelLabel("meta")).toBe("Instagram and Facebook");
    expect(trackingChannelLabel("google_ads")).toBe("Google Ads");
    expect(trackingChannelLabel("pinterest")).toBe("pinterest");
  });
  it("every verdict reason reads as a sentence, and an unknown one is not shown raw", () => {
    for (const r of ["no_click_id", "conflicting_click_ids", "no_paid_campaign", "click_after_order"]) expect(attributionReasonLabel(r)).not.toBe("Another reason");
    expect(attributionReasonLabel("brand_new")).toBe("Another reason");
  });
  it("a tag state is a word, so colour is never the only signal", () => {
    expect(tagWord("working")).toEqual({ tone: "ok", word: "Working" });
    expect(tagWord("not_seen_recently").tone).toBe("high");
    expect(tagWord("cannot_measure").word).toBe("Cannot be checked");
    expect(tagWord("not_connected").word).toBe("Not connected");
  });
  it("★none_seen is the only state that tells a merchant something is wrong; too early claims nothing", () => {
    const c = { ordersChecked: 12, ordersWithClickId: 0, windowDays: 30 };
    expect(clickCaptureLine("none_seen", c)?.tone).toBe("high");
    expect(clickCaptureLine("too_early", { ...c, ordersChecked: 3 })?.tone).toBe("med");
    expect(clickCaptureLine("capturing", { ...c, ordersWithClickId: 4 })?.text).toContain("4 of 12");
    expect(clickCaptureLine("not_applicable", c)).toBeNull();
  });
});
