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
    const html = renderToStaticMarkup(<PlanGroups groups={groups} data={data} now={0} />);
    expect(html).toContain("Christmas hampers");
    expect(html).toContain("Started");
    expect(html).toContain("2 campaigns from one plan");
    expect(html).toContain("150");
    expect(html).toContain("/dashboard/growth/campaigns/m1?channel=meta");
    expect(html).toContain("/dashboard/growth/campaigns/g1?channel=google");
    expect(html).toContain("/dashboard/growth/campaigns/p1/started");
  });
  it("★round 9 (B12): a plan still starting past the SERVER's deadline is listed with a Taking longer pill, on the server's time; before it, Starting", () => {
    const plan: CampaignPlan = { ...base, id: "p5", name: "Slow plan", status: "starting", serverNow: "2026-12-22T10:20:00Z", start: { at: "2026-12-22T10:00:00Z", deadline: "2026-12-22T10:15:00Z", outcome: "in_progress", channels: [{ channel: "meta", state: "started", platformCampaignId: "m5" }] } };
    const { groups } = groupByPlan([row("meta", "m5", 10)], [plan]);
    expect(renderToStaticMarkup(<PlanGroups groups={groups} data={data} now={Date.parse("2026-12-22T10:20:00Z")} />)).toContain("Taking longer");
    const early = renderToStaticMarkup(<PlanGroups groups={groups} data={data} now={Date.parse("2026-12-22T10:05:00Z")} />);
    expect(early).toContain("Starting");
    expect(early).not.toContain("Taking longer");
  });
  it("★round 11: a retry plan with a made Meta channel is not said to have made nothing; under a filter its header-only group is not drawn at all", () => {
    const retry: CampaignPlan = { ...base, id: "p7", name: "Retry plan", status: "starting", start: { at: "2026-12-22T10:00:00Z", outcome: "in_progress", channels: [{ channel: "meta", state: "started", platformCampaignId: "m7" }, { channel: "google", state: "refused" }] } };
    // the Running filter (or a search) left no rows: the plan's campaign is only filtered out
    expect(groupByPlan([], [retry], { listEmptyStarting: false }).groups).toEqual([]);
    // nothing narrows the list, yet the campaign is not in it yet: the words do not say nothing was made
    const listed = renderToStaticMarkup(<PlanGroups groups={groupByPlan([], [retry]).groups} data={data} now={0} />);
    expect(listed).toContain("Retry plan");
    expect(listed).toContain("Its campaigns are not in this list yet");
    expect(listed).not.toContain("No campaign is made yet");
    // a fresh Start with no channel made says so
    const fresh: CampaignPlan = { ...base, id: "p8", name: "Fresh plan", status: "starting", start: { at: "2026-12-22T10:00:00Z", outcome: "in_progress", channels: [] } };
    const none = renderToStaticMarkup(<PlanGroups groups={groupByPlan([], [fresh]).groups} data={data} now={0} />);
    expect(none).toContain("No campaign is made yet");
  });
  it("★RG-P-01 a TikTok campaign joins its plan group and the table instead of crashing the page", () => {
    const plan: CampaignPlan = { ...base, id: "p2", name: "TikTok plan", status: "started", start: { at: "x", outcome: "all_started", channels: [{ channel: "tiktok", state: "started", campaignId: "t1" }] } };
    const { groups, rest } = groupByPlan([row("tiktok", "t1", 20)], [plan]);
    expect(rest).toEqual([]);
    const html = renderToStaticMarkup(<PlanGroups groups={groups} data={data} now={0} />);
    expect(html).toContain("TikTok");
    expect(html).toContain("/dashboard/growth/campaigns/t1?channel=tiktok");
  });
  it("★RG-P-02 a Meta campaign opens by the platform id (the page reads the platform's list), not Peakhour's row id", () => {
    const plan: CampaignPlan = { ...base, id: "p3", name: "Meta plan", status: "started", start: { at: "x", outcome: "all_started", channels: [{ channel: "meta", state: "started", campaignId: "aaaaaaaaaaaaaaaaaaaaaaaa" }] } };
    const r = { ...row("meta", "aaaaaaaaaaaaaaaaaaaaaaaa", 5), platformCampaignId: "120000" } as CampaignRow;
    const html = renderToStaticMarkup(<PlanGroups groups={groupByPlan([r], [plan]).groups} data={data} now={0} />);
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
    expect(renderToStaticMarkup(<PlanGroups groups={[]} data={data} now={0} />)).toBe("");
  });
});
