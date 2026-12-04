import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CeilingRefusalButton } from "./ceiling-refusal-button";
import { ceilingRefusalFix } from "@/lib/ads-ceiling-refusal";

describe("CeilingRefusalButton", () => {
  it("is one link to the fix, labelled for it", () => {
    const fix = ceilingRefusalFix("BUDGET_ENVELOPE_EXCEEDED", { noTimeZone: true })!;
    const out = renderToStaticMarkup(<CeilingRefusalButton fix={fix} />);
    expect(out).toContain('href="/dashboard/settings/autonomy"');
    expect(out).toContain("Open Rules");
  });
});

describe("CeilingRefusalButton with named campaigns (NC-3)", () => {
  it("shows each as a link above the button", () => {
    const fix = ceilingRefusalFix("BUDGET_ENVELOPE_EXCEEDED", { committedCampaigns: [{ platform: "linkedin", name: "TEST CAMPAIGN", status: "paused" }] })!;
    const out = renderToStaticMarkup(<CeilingRefusalButton fix={fix} />);
    expect(out).toContain('href="/dashboard/growth/campaigns?channel=linkedin"');
    expect(out).toContain("LinkedIn · TEST CAMPAIGN · paused");
    expect(out).toContain("Change ceiling");
  });
});
