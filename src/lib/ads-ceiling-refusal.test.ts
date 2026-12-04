import { describe, expect, it } from "vitest";
import { ceilingRefusalFix, ceilingRefusalFixOf, committedCampaignLinks } from "./ads-ceiling-refusal";

describe("ceilingRefusalFix", () => {
  it("sends a missing time zone to Rules", () => {
    expect(ceilingRefusalFix("BUDGET_ENVELOPE_EXCEEDED", { noTimeZone: true })).toEqual({ label: "Open Rules", href: "/dashboard/settings/autonomy" });
  });
  it("sends a missing plan to Growth home", () => {
    expect(ceilingRefusalFix("BUDGET_ENVELOPE_EXCEEDED", { noMandate: true })).toEqual({ label: "Set up Growth", href: "/dashboard/growth" });
  });
  it("gives no button for a missing exchange rate", () => {
    expect(ceilingRefusalFix("BUDGET_ENVELOPE_EXCEEDED", { noExchangeRate: true })).toBeUndefined();
  });
  it("sends an over-the-ceiling refusal to where the ceiling is edited", () => {
    expect(ceilingRefusalFix("BUDGET_ENVELOPE_EXCEEDED", { monthlyCeiling: 1000, projectedMonth: 1500 })).toEqual({ label: "Change ceiling", href: "/dashboard/settings/autonomy" });
    expect(ceilingRefusalFix("BUDGET_ENVELOPE_EXCEEDED", undefined)?.label).toBe("Change ceiling");
  });
  it("ignores every other code", () => {
    expect(ceilingRefusalFix("CURRENCY_MISMATCH", { noTimeZone: true })).toBeUndefined();
    expect(ceilingRefusalFix(undefined, {})).toBeUndefined();
  });
  it("reads an error object, and tolerates a non-error", () => {
    expect(ceilingRefusalFixOf({ code: "BUDGET_ENVELOPE_EXCEEDED", details: { noTimeZone: true } })?.href).toBe("/dashboard/settings/autonomy");
    expect(ceilingRefusalFixOf(new Error("x"))).toBeUndefined();
    expect(ceilingRefusalFixOf(null)).toBeUndefined();
  });
});

describe("NC-3 committed campaigns", () => {
  const details = {
    monthlyCeiling: 300,
    committedCampaigns: [
      { platform: "linkedin", name: "TEST CAMPAIGN", status: "paused" },
      { platform: "meta", name: " ", status: "active" },
      { platform: "weird", name: "skipped" },
      { platform: "constructor", name: "proto" },
    ],
  };
  it("lists the named campaigns as links to their channel tab, and keeps the Change ceiling button", () => {
    const fix = ceilingRefusalFix("BUDGET_ENVELOPE_EXCEEDED", details)!;
    expect(fix.label).toBe("Change ceiling");
    expect(fix.committed).toEqual([
      { label: "LinkedIn · TEST CAMPAIGN · paused", href: "/dashboard/growth/campaigns?channel=linkedin" },
      { label: "Meta · Unnamed campaign · active", href: "/dashboard/growth/campaigns?channel=meta" },
    ]);
  });
  it("tolerates garbage", () => {
    expect(committedCampaignLinks({ committedCampaigns: "x" })).toEqual([]);
    expect(committedCampaignLinks(null)).toEqual([]);
  });
});
