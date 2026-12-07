import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, replace: () => {} }), usePathname: () => "/x", useSearchParams: () => new URLSearchParams() }));

const { PlanGroups } = await import("./campaigns-screen");
const { groupByPlan } = await import("@/lib/campaign-plan-group");
const { draftPlan } = await import("@/lib/api/campaign-plan");
type CampaignPlan = import("@/lib/api/campaign-plan").CampaignPlan;
type CampaignRow = import("@/lib/growth-console").CampaignRow;

const base = draftPlan({ goal: "orders", text: "Hampers", budget: 1000 }, { id: "p1", now: new Date("2026-12-05T00:00:00Z"), currency: "INR", connections: {} });
const row = (platform: string, id: string, spend: number) => ({ platform, id, name: `${platform} ${id}`, status: "active", spend: { value: spend, currency: "INR" } }) as unknown as CampaignRow;
const data = { totals: { spend: { value: 0, currency: "INR" } }, pacing: { spentThisMonth: { value: 0, currency: "INR" } } } as never;

describe("Campaigns grouped under their plan", () => {
  it("shows the plan's name, its state, one line per channel campaign and the summed spend, linking to what Start did", () => {
    const plan: CampaignPlan = { ...base, id: "p1", name: "Christmas hampers", status: "started", start: { at: "x", outcome: "all_started", channels: [{ channel: "meta", state: "started", platformCampaignId: "m1" }, { channel: "google", state: "started", campaignIds: ["g1"] }] } };
    const { groups } = groupByPlan([row("meta", "m1", 100), row("google_ads", "g1", 50)], [plan]);
    const html = renderToStaticMarkup(<PlanGroups groups={groups} data={data} />);
    expect(html).toContain("Christmas hampers");
    expect(html).toContain("Started");
    expect(html).toContain("2 campaigns from one plan");
    expect(html).toContain("150");
    expect(html).toContain("/dashboard/growth/campaigns/m1?channel=meta");
    expect(html).toContain("/dashboard/growth/campaigns/g1?channel=google");
    expect(html).toContain("/dashboard/growth/campaigns/p1/started");
  });
  it("draws nothing when no plan has a campaign in the list", () => {
    expect(renderToStaticMarkup(<PlanGroups groups={[]} data={data} />)).toBe("");
  });
});
