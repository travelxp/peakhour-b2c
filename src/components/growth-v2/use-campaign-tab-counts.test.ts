import { describe, expect, it } from "vitest";
import { tagFixes } from "./use-campaign-tab-counts";
import { CAMPAIGNS_TABS } from "./campaigns-tabs";

describe("the Campaigns tab strip", () => {
  it("is in the drawn order: Campaigns, Audiences, Ad creatives, Tracking, Reports", () => {
    expect(CAMPAIGNS_TABS.map((t) => t.label)).toEqual(["Campaigns", "Audiences", "Ad creatives", "Tracking", "Reports"]);
  });
  it("counts the tags that need a fix: the site tag always, the LinkedIn tag only once it is set up", () => {
    expect(tagFixes("firing", undefined)).toBe(0);
    expect(tagFixes("never_fired", undefined)).toBe(1);
    // a quiet tag is installed, not a fix
    expect(tagFixes("firing", "not_seen_recently")).toBe(0);
    expect(tagFixes("not_seen_recently", "never_fired")).toBe(1);
    expect(tagFixes("never_fired", "never_fired")).toBe(2);
    expect(tagFixes(undefined, "firing")).toBe(1);
  });
});
