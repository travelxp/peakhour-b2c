// @vitest-environment jsdom
import * as React from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 60_000 });

/**
 * RV-960: a Google campaign with no ad account on file (it lists in Campaigns; the old Google panel listed it "pause-only"). Google's settings, ads and targeting
 * reads are refused for such a row, but the api never refuses a pause for a missing account, so its page opens with Pause and nothing it cannot do.
 */
const h = vi.hoisted(() => ({
  status: "active",
  setStatus: vi.fn(),
  getSettings: vi.fn(),
  getAdGroups: vi.fn(),
  getBidding: vi.fn(),
  getTargeting: vi.fn(),
  listCampaigns: vi.fn(),
  tab: "overview",
}));

vi.mock("@/hooks/use-business-zone", () => ({ useBusinessZone: () => "Asia/Kolkata", useCampaignZone: () => { const z: string | undefined = "Asia/Kolkata"; return { zone: z, status: z ? "ready" : "loading", retry: () => undefined }; } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: () => {} }), usePathname: () => "/x", useSearchParams: () => new URLSearchParams(`tab=${h.tab}`) }));
vi.mock("@/providers/auth-provider", () => {
  const v = { business: { _id: "B1" }, org: { _id: "O1" }, orgs: [{ _id: "O1", role: "owner" }] };
  return { useAuth: () => v, useOptionalAuth: () => v };
});
vi.mock("@/hooks/use-can-spend", () => ({ useCanSpend: () => true }));
vi.mock("./use-can-pause", async (orig) => ({ ...(await orig<typeof import("./use-can-pause")>()), useCanPause: () => true }));
vi.mock("@/hooks/use-channel-settings-spec", () => ({ useChannelSettingsSpec: () => ({ spec: {}, isPending: false, isError: false, refetch: () => undefined }) }));
vi.mock("./use-plan-drafts", () => ({ useStartedPlans: () => ({ plans: [], ready: true }) }));
vi.mock("@/components/console/tabs-strip", () => ({ TabsStrip: () => null }));
vi.mock("@/components/console/window-picker", () => ({ WindowPicker: () => null, useWindow: () => ({ from: "a", to: "b", label: "Last 28 days" }) }));
vi.mock("@/lib/api/campaign-performance", () => ({ campaignPerformanceApi: { read: async () => ({ totals: {} }) } }));
vi.mock("@/lib/api/meta-ads", () => ({ metaAdsApi: {} }));
vi.mock("@/lib/api/linkedin-ads", () => ({ linkedInAdsApi: {} }));
vi.mock("@/lib/api/x-ads", () => ({ xAdsApi: {} }));
vi.mock("@/lib/api/tiktok-ads", () => ({ tiktokAdsApi: {} }));
vi.mock("@/lib/api/google-ads", () => ({
  googleAdsApi: {
    listCampaigns: (...a: unknown[]) => h.listCampaigns(...a),
    getSettings: (...a: unknown[]) => h.getSettings(...a),
    getAdGroups: (...a: unknown[]) => h.getAdGroups(...a),
    getBidding: (...a: unknown[]) => h.getBidding(...a),
    getTargeting: (...a: unknown[]) => h.getTargeting(...a),
    setStatus: (...a: unknown[]) => h.setStatus(...a),
  },
}));
vi.mock("@/lib/api/campaign-edit", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/campaign-edit")>()),
  campaignEditApi: { writable: async () => ({ channel: "google", settings: ["name"], editable: true }), save: vi.fn(), changes: async () => ({ entries: [], more: false }), undo: vi.fn() },
}));

const { CampaignEditScreen } = await import("./campaign-edit-screen");
const { loadGoogle } = await import("./use-campaign-detail");

let root: Root | undefined;
const flush = async () => { for (let i = 0; i < 8; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
async function mount() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(<QueryClientProvider client={qc}><CampaignEditScreen id="google:g9" /></QueryClientProvider>); });
  await flush();
}
const text = () => document.body.textContent ?? "";
const button = (name: RegExp) => [...document.querySelectorAll("button")].find((b) => name.test(b.getAttribute("aria-label") ?? b.textContent ?? "")) as HTMLButtonElement | undefined;
const ORPHAN = { id: "g9", name: "Linen search", status: "active", platformCampaignId: "777", currency: "INR", budget: { spent: 40 }, createdAt: "2026-12-01" };

beforeAll(() => { HTMLElement.prototype.showPopover ??= function () {}; HTMLElement.prototype.hidePopover ??= function () {}; Element.prototype.getAnimations ??= () => []; });
beforeEach(() => {
  h.status = "active"; h.tab = "overview";
  h.listCampaigns.mockReset().mockImplementation(async () => ({ campaigns: [{ ...ORPHAN, status: h.status }] }));
  for (const f of [h.getSettings, h.getAdGroups, h.getBidding, h.getTargeting]) f.mockReset().mockRejectedValue(new Error("NOT_CREATED_YET: Google Ads hasn't confirmed this campaign yet"));
  h.setStatus.mockReset().mockResolvedValue(undefined);
});
afterEach(() => { act(() => root?.unmount()); document.body.replaceChildren(); root = undefined; });

describe("Google campaign with no ad account on file", () => {
  it("★the loader does not read the account-level routes the api refuses for it, and marks the page pause-only", async () => {
    const d = await loadGoogle("g9");
    expect(d).toMatchObject({ channel: "google", id: "g9", name: "Linen search", status: "active", pauseOnly: true, spent: 40 });
    expect(d).not.toHaveProperty("adAccountId");
    expect(h.getSettings).not.toHaveBeenCalled();
    expect(h.getAdGroups).not.toHaveBeenCalled();
    expect(h.getBidding).not.toHaveBeenCalled();
  });

  it("★a row Google never confirmed says so and offers no Pause", async () => {
    h.listCampaigns.mockResolvedValue({ campaigns: [{ id: "g9", name: "Draft", status: "active", createdAt: "x" }] });
    expect(await loadGoogle("g9")).toMatchObject({ pauseOnly: true, notCreated: true });
    await mount();
    expect(text()).toContain("Not created in Google yet");
    expect(button(/^Pause$/)).toBeUndefined();
    expect(h.getSettings).not.toHaveBeenCalled();
  });

  it("a campaign WITH an account is read as before (settings are asked for)", async () => {
    h.listCampaigns.mockResolvedValue({ campaigns: [{ ...ORPHAN, adAccountId: "123" }] });
    h.getSettings.mockResolvedValue({ settings: { name: "Linen search", channelType: "SEARCH", budget: { amount: 500, currencyCode: "INR" } } });
    h.getAdGroups.mockResolvedValue({ ads: [] });
    h.getBidding.mockResolvedValue({ bidding: null });
    const d = await loadGoogle("g9");
    expect(d).not.toHaveProperty("pauseOnly");
    expect(h.getSettings).toHaveBeenCalledWith("g9");
  });

  it("★the page opens, says it is pause-only, and Pause pauses it", async () => {
    await mount();
    expect(text()).toContain("Linen search");
    expect(text()).toContain("can only be paused here");
    expect(button(/^Remove campaign/)).toBeUndefined();
    await act(async () => { button(/^Pause$/)!.click(); });
    await act(async () => { button(/^Pause campaign$/)!.click(); });
    await flush();
    expect(h.setStatus).toHaveBeenCalledWith("g9", "PAUSED");
  });

  it("★a paused one offers no Resume (a start needs the row's own account), and its Settings and Ads tabs read nothing", async () => {
    h.status = "paused";
    await mount();
    expect(button(/^Resume$/)).toBeUndefined();
    act(() => root?.unmount()); document.body.replaceChildren();
    h.tab = "settings";
    await mount();
    act(() => root?.unmount()); document.body.replaceChildren();
    h.tab = "ads";
    await mount();
    expect(h.getTargeting).not.toHaveBeenCalled();
    expect(h.getAdGroups).not.toHaveBeenCalled();
    expect(h.getSettings).not.toHaveBeenCalled();
  });
});
