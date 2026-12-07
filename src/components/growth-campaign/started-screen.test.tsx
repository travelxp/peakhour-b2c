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
});
