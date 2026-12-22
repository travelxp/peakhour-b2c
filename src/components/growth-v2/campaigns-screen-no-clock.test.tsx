// @vitest-environment jsdom
/**
 * RV-960: the Campaigns page never leaves a merchant with nothing to manage. With no business time zone the figures table cannot be built, so each
 * campaign is still listed (name, channel, status, a link to its page) with its figures marked "Needs your time zone"; a failed read keeps its retry;
 * and the lead form card is there in every state.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({
  drafts: [] as unknown[],
  channels: { data: undefined as unknown, isError: false, refetch: vi.fn() },
  integrations: vi.fn(),
  metaAccounts: vi.fn(),
  metaCampaigns: vi.fn(),
  googleCampaigns: vi.fn(),
  linkedinCampaigns: vi.fn(),
  xAccounts: vi.fn(),
  xCampaigns: vi.fn(),
  tiktokCampaigns: vi.fn(),
}));

vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "biz-1" } }), useOptionalAuth: () => ({ business: { _id: "biz-1" } }) }));
vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard/growth/campaigns", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/api/growth-v2", async (orig) => ({ ...(await orig<typeof import("@/lib/api/growth-v2")>()), useGrowthV2Channels: () => h.channels }));
vi.mock("@/lib/api", async (orig) => ({ ...(await orig<typeof import("@/lib/api")>()), api: { get: (url: string) => (url === "/v1/integrations" ? h.integrations() : Promise.reject(new Error(`unexpected ${url}`))) } }));
vi.mock("@/lib/api/meta-ads", async (orig) => ({ ...(await orig<typeof import("@/lib/api/meta-ads")>()), metaAdsApi: { listAdAccounts: h.metaAccounts, listCampaigns: h.metaCampaigns, insights: vi.fn().mockResolvedValue([]) } }));
vi.mock("@/lib/api/google-ads", async (orig) => ({ ...(await orig<typeof import("@/lib/api/google-ads")>()), googleAdsApi: { listCampaigns: h.googleCampaigns } }));
vi.mock("@/lib/api/linkedin-ads", async (orig) => ({ ...(await orig<typeof import("@/lib/api/linkedin-ads")>()), linkedInAdsApi: { managedCampaigns: h.linkedinCampaigns } }));
vi.mock("@/lib/api/x-ads", async (orig) => ({ ...(await orig<typeof import("@/lib/api/x-ads")>()), xAdsApi: { listAccounts: h.xAccounts, listCampaigns: h.xCampaigns } }));
vi.mock("@/lib/api/tiktok-ads", async (orig) => ({ ...(await orig<typeof import("@/lib/api/tiktok-ads")>()), tiktokAdsApi: { listCampaigns: h.tiktokCampaigns } }));
vi.mock("@/components/integrations/oauth-connect-result", () => ({ OAuthConnectResult: () => null }));
vi.mock("@/components/ads/advertising-declaration-section", () => ({ AdvertisingDeclarationSection: () => null }));
vi.mock("@/components/growth-campaign/linkedin-campaign-parts", () => ({ LinkedInCampaignsNotice: () => null }));
vi.mock("@/components/growth-campaign/use-plan-drafts", () => ({ useStartedPlans: () => ({ plans: [] }), usePlanDrafts: () => ({ drafts: h.drafts, ready: true, isError: false, refetch: vi.fn() }) }));
vi.mock("./campaigns-tabs", () => ({ CampaignsTabs: () => null }));
vi.mock("./lead-form-card", () => ({ LeadFormCard: () => <section data-testid="lead-form-card">LEAD-FORM-CARD</section> }));

const { CampaignsScreen } = await import("./campaigns-screen");
const { ApiError } = await import("@/lib/api");

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  h.channels = { data: undefined, isError: false, refetch: vi.fn() };
  h.integrations.mockReset().mockResolvedValue({ integrations: [] });
  for (const f of [h.metaAccounts, h.metaCampaigns, h.googleCampaigns, h.linkedinCampaigns, h.xAccounts, h.xCampaigns, h.tiktokCampaigns]) f.mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <CampaignsScreen />
      </QueryClientProvider>,
    );
  });
  for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}

describe("Campaigns without a time zone or without a read", () => {
  it("★no time zone: the campaigns of the connected channels are still listed with a link to each page, figures say they need the time zone, and the lead form card is there", async () => {
    h.channels = { data: { refusal: "NO_BUSINESS_CLOCK", preview: false }, isError: false, refetch: vi.fn() };
    h.integrations.mockResolvedValue({ integrations: [{ provider: "google_ads", connected: true, status: "active" }, { provider: "linkedin_ads", connected: true, status: "active" }] });
    h.googleCampaigns.mockResolvedValue({ campaigns: [
      { id: "g1", name: "Linen search", status: "active", platformCampaignId: "777", createdAt: "2026-12-01" },
      { id: "g2", name: "Old no-account row", status: "paused", platformCampaignId: "778", createdAt: "2026-12-01" },
      { id: "g3", name: "Removed one", status: "archived", platformCampaignId: "779", createdAt: "2026-12-01" },
    ] });
    h.linkedinCampaigns.mockResolvedValue({ campaigns: [{ _id: "l1", platform: "linkedin", name: "Boosted post", status: "active" }] });
    await mount();
    const text = container.textContent ?? "";
    expect(text).toContain("Set your business time zone in Settings first");
    // The business time zone is set in Settings, General (one source for every page), so that is where the link goes.
    const set = [...container.querySelectorAll("a")].find((a) => a.textContent === "Set time zone");
    expect(set?.getAttribute("href")).toBe("/dashboard/settings");
    expect(text).toContain("Linen search");
    expect(text).toContain("Old no-account row");
    expect(text).toContain("Boosted post");
    expect(text).not.toContain("Removed one");
    expect(text).toContain("Needs your time zone");
    const hrefs = [...container.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(hrefs).toContain("/dashboard/growth/campaigns/g2?channel=google");
    expect(hrefs).toContain("/dashboard/growth/campaigns/l1?channel=linkedin");
    expect(container.querySelector('[data-testid="lead-form-card"]')).not.toBeNull();
    // A channel that is not connected is not read.
    expect(h.metaAccounts).not.toHaveBeenCalled();
    expect(h.xAccounts).not.toHaveBeenCalled();
  });

  it("★no time zone: Instagram and Facebook and X are read for enabled ad accounts only", async () => {
    h.channels = { data: { refusal: "NO_BUSINESS_CLOCK", preview: false }, isError: false, refetch: vi.fn() };
    h.integrations.mockResolvedValue({ integrations: [{ provider: "facebook", connected: true, status: "active", account: { extra: { adAccounts: [{ id: "act_1", name: "Main" }, { id: "act_2", name: "Not ours" }], adAccountChoice: { enabledIds: ["act_1"], defaultId: "act_1" } } } }, { provider: "x_ads", connected: true, status: "active" }] });
    h.metaAccounts.mockResolvedValue({ accounts: [{ id: "act_1", name: "Main", currency: "INR" }, { id: "act_2", name: "Not ours", currency: "INR" }], enabledIds: ["act_1"], defaultId: "act_1" });
    h.metaCampaigns.mockResolvedValue({ campaigns: [{ id: "m1", name: "Spring reach", status: "ACTIVE", objective: "x", createdTime: "", updatedTime: "" }] });
    h.xAccounts.mockResolvedValue({ accounts: [{ id: "x1", name: "X main" }, { id: "x2", name: "X other" }], enabledIds: ["x1"] });
    h.xCampaigns.mockResolvedValue([{ id: "xc1", name: "X launch", status: "ACTIVE", onRecord: true }]);
    await mount();
    const text = container.textContent ?? "";
    expect(text).toContain("X launch");
    expect(h.xCampaigns).toHaveBeenCalledTimes(1);
    expect(h.xCampaigns).toHaveBeenCalledWith("x1");
    expect(h.metaCampaigns.mock.calls.map(([id]) => id)).toEqual(["act_1"]);
    expect(text).toContain("Spring reach");
  });

  it("★TikTok campaigns are listed (a row TikTok never confirmed is not); an api without the list route (404) is no rows and no error note", async () => {
    h.channels = { data: { refusal: "NO_BUSINESS_CLOCK", preview: false }, isError: false, refetch: vi.fn() };
    h.integrations.mockResolvedValue({ integrations: [{ provider: "tiktok_ads", connected: true, status: "active" }] });
    h.tiktokCampaigns.mockResolvedValue({ truncated: false, campaigns: [{ id: "t1", name: "Hampers video", status: "paused", confirmed: true }, { id: "t2", name: "Unsettled", status: "draft", confirmed: false }] });
    await mount();
    expect(container.textContent).toContain("Hampers video");
    expect(container.textContent).not.toContain("Unsettled");
    expect([...container.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toContain("/dashboard/growth/campaigns/t1?channel=tiktok");
    act(() => root.unmount());
    container.replaceChildren();
    root = createRoot(container);
    h.tiktokCampaigns.mockReset().mockRejectedValue(new ApiError("NOT_FOUND", "Not found", 404));
    await mount();
    expect(container.textContent).not.toContain("could not be read just now");
    expect(container.querySelector('[data-slot="campaigns-no-clock"]')).not.toBeNull();
  });

  it("★a failed campaigns read keeps its Try again and still shows the lead form card", async () => {
    h.channels = { data: undefined, isError: true, refetch: vi.fn() };
    await mount();
    expect(container.textContent).toContain("Couldn't load your campaigns");
    expect([...container.querySelectorAll("button")].some((b) => b.textContent?.includes("Try again"))).toBe(true);
    expect(container.querySelector('[data-testid="lead-form-card"]')).not.toBeNull();
  });
});
