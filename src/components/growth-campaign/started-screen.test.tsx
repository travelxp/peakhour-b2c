import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, replace: () => {} }), usePathname: () => "/x", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" }, org: { _id: "o1", currency: "INR" }, orgs: [{ _id: "o1", role: "owner" }] }) }));
vi.mock("./use-plan-context", () => ({ usePlanContext: () => ({ money: (n: number) => `Rs ${n}` }) }));

const { StartedScreen } = await import("./started-screen");
const { PLANS_KEY } = await import("./use-plan-drafts");
const { draftPlan } = await import("@/lib/api/campaign-plan");
type CampaignPlan = import("@/lib/api/campaign-plan").CampaignPlan;

const base = draftPlan({ goal: "orders", text: "Sell hampers", budget: 10000 }, { id: "p1", now: new Date("2026-12-05T00:00:00Z"), currency: "INR", connections: { meta: "connected", google: "connected", linkedin: "absent", x: "absent" }, endDate: "2026-12-20" });

function render(plan: CampaignPlan | undefined, id = "p1") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  if (plan) qc.setQueryData([PLANS_KEY, "b1", "one", id], plan);
  return renderToStaticMarkup(<QueryClientProvider client={qc}><StartedScreen id={id} /></QueryClientProvider>);
}

describe("the started page", () => {
  it("lists what each channel did, in its own words, with a link to what was made", () => {
    const html = render({
      ...base,
      status: "start_failed",
      start: {
        at: "2026-12-05T10:00:00Z",
        outcome: "rolled_back",
        channels: [
          { channel: "meta", state: "rolled_back", message: "Paused again: Google was refused.", campaignId: "c1", budget: 6000 },
          { channel: "google", state: "refused", code: "AD_ACCOUNT_NOT_ALLOWED", message: "That ad account is not allowed for this business." },
        ],
      },
    });
    expect(html).toContain("Rolled back");
    expect(html).toContain("Instagram and Facebook");
    expect(html).toContain("Paused again: Google was refused.");
    expect(html).toContain("That ad account is not allowed for this business.");
    expect(html).toContain("Refused");
    expect(html).toContain("Nothing is spending");
    expect(html).toContain("/dashboard/growth/campaigns/c1");
    expect(html).toContain("Back to the plan");
  });
  it("calls a started plan Started and does not offer to go back and edit it", () => {
    const html = render({ ...base, status: "started", start: { at: "x", outcome: "all_started", channels: [{ channel: "meta", state: "started", campaignId: "c1" }] } });
    expect(html).toContain("Started");
    expect(html).toContain("created on every channel you chose");
    expect(html).not.toContain("Back to the plan");
  });
  it("★a TikTok campaign's Open link names its channel, so its campaign page can load it", () => {
    const html = render({ ...base, status: "started", start: { at: "x", outcome: "all_started", channels: [{ channel: "tiktok", state: "created_paused", campaignId: "t1" }, { channel: "meta", state: "started", campaignId: "c1" }] } });
    expect(html).toContain("/dashboard/growth/campaigns/t1?channel=tiktok");
    expect(html).toContain('/dashboard/growth/campaigns/c1?channel=meta"');
  });
  it("never claims a start for a plan that has not been started", () => {
    const html = render({ ...base, status: "draft" });
    expect(html).toContain("Nothing has been created from this plan");
    expect(html).not.toContain("created on every channel");
  });
  it("★only a refusal the platform sent is put in the platform's mouth", () => {
    const channels = [
      { channel: "meta", state: "refused", source: "platform", message: "Ad account disabled." },
      { channel: "google", state: "refused", source: "peakhour", message: "Add a landing page first." },
    ] as never;
    const html = render({ ...base, status: "start_failed", start: { at: "x", outcome: "nothing_created", channels } });
    expect(html).toContain("Instagram and Facebook says: Ad account disabled.");
    expect(html).toContain("Add a landing page first.");
    expect(html).not.toContain("says: Add a landing page");
  });
  it("★shows how the plan ended, and the lift only when the test had the power", () => {
    const result = { at: "2026-12-21T00:00:00Z", currency: "INR", spend: 9000, summary: "It ran its 15 days.", holdout: { regionKey: "r", label: "Pune", treated: 1, control: 1, scaledControl: 1, power: "low", lowReason: "Pune had too few orders to say." } };
    const html = render({ ...base, status: "started", result, start: { at: "x", outcome: "all_started", channels: [{ channel: "meta", state: "started", campaignId: "c1" }] } } as never);
    expect(html).toContain("How it ended");
    expect(html).toContain("Spent Rs 9000");
    expect(html).toContain("Pune had too few orders to say.");
    expect(html).not.toContain("added about");
  });
  it("★round 9: a Start that is running (status starting, before the server's deadline) has no Back to the plan link (the plan is locked), and says it is starting even before a channel has answered", () => {
    const html = render({ ...base, status: "starting", serverNow: "2026-12-22T10:05:00Z", start: { at: "2026-12-22T10:00:00Z", deadline: "2026-12-22T10:15:00Z", outcome: "in_progress", channels: [] } } as never);
    expect(html).not.toContain("Back to the plan");
    expect(html).toContain("Starting now");
    expect(html).not.toContain("Nothing has been created");
  });
  it("★round 9: past the SERVER's deadline the page says Taking longer, keeps Back to the plan, and is still not a failure", () => {
    const html = render({ ...base, status: "starting", serverNow: "2026-12-22T10:20:00Z", start: { at: "2026-12-22T10:00:00Z", deadline: "2026-12-22T10:15:00Z", outcome: "in_progress", channels: [] } } as never);
    expect(html).toContain("Taking longer than usual");
    expect(html).toContain("Back to the plan");
    expect(html).toContain("Taking longer");
    expect(html).not.toContain("Starting now");
    expect(html).not.toContain("Not started");
  });
  it("★round 9: a plan whose status is draft is not running, whatever an old record says", () => {
    const html = render({ ...base, status: "draft", start: { at: "2026-12-22T10:00:00Z", deadline: "2026-12-22T10:15:00Z", outcome: "in_progress", channels: [] } } as never);
    expect(html).not.toContain("Starting now");
  });
  it("shows who started it and the daily amount, and what happens next", () => {
    const html = render({ ...base, status: "started", startedByName: "Asha Rao", start: { at: "x", outcome: "all_started", channels: [{ channel: "meta", state: "started", campaignId: "c1" }] } });
    expect(html).toContain("started by Asha Rao");
    expect(html).toContain("a day");
    expect(html).toContain("What happens next");
    expect(html).toContain("Open the campaign");
  });
});
