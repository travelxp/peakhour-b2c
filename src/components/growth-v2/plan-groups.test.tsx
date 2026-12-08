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
  it("★RG-P-01 a TikTok campaign joins its plan group and the table instead of crashing the page", () => {
    const plan: CampaignPlan = { ...base, id: "p2", name: "TikTok plan", status: "started", start: { at: "x", outcome: "all_started", channels: [{ channel: "tiktok", state: "started", campaignId: "t1" }] } };
    const { groups, rest } = groupByPlan([row("tiktok", "t1", 20)], [plan]);
    expect(rest).toEqual([]);
    const html = renderToStaticMarkup(<PlanGroups groups={groups} data={data} />);
    expect(html).toContain("TikTok");
    expect(html).toContain("/dashboard/growth/campaigns/t1?channel=tiktok");
  });
  it("★RG-P-02 a Meta campaign opens by the platform id (the page reads the platform's list), not Peakhour's row id", () => {
    const plan: CampaignPlan = { ...base, id: "p3", name: "Meta plan", status: "started", start: { at: "x", outcome: "all_started", channels: [{ channel: "meta", state: "started", campaignId: "aaaaaaaaaaaaaaaaaaaaaaaa" }] } };
    const r = { ...row("meta", "aaaaaaaaaaaaaaaaaaaaaaaa", 5), platformCampaignId: "120000" } as CampaignRow;
    const html = renderToStaticMarkup(<PlanGroups groups={groupByPlan([r], [plan]).groups} data={data} />);
    expect(html).toContain("/dashboard/growth/campaigns/120000?channel=meta");
    expect(html).not.toContain("campaigns/aaaaaaaaaaaaaaaaaaaaaaaa?");
  });
  it("★a paused campaign an earlier Start made stays under its plan by planId, even when the latest record no longer names it", () => {
    const plan: CampaignPlan = { ...base, id: "p4", name: "Retried plan", status: "start_failed", start: { at: "x", outcome: "rolled_back", channels: [{ channel: "google", state: "started", campaignId: "g9" }] } };
    const old = { ...row("meta", "m-old", 7), planId: "p4" } as CampaignRow;
    const { groups, rest } = groupByPlan([row("google_ads", "g9", 3), old, row("meta", "m-other", 1)], [plan]);
    expect(groups[0]!.items.map((i) => i.row.id).sort()).toEqual(["g9", "m-old"]);
    expect(rest.map((r) => r.id)).toEqual(["m-other"]);
  });
  it("draws nothing when no plan has a campaign in the list", () => {
    expect(renderToStaticMarkup(<PlanGroups groups={[]} data={data} />)).toBe("");
  });
});
