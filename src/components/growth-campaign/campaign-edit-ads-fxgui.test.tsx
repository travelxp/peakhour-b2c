// @vitest-environment jsdom
import * as React from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 60_000 });

const h = vi.hoisted(() => ({
  tab: "ads",
  canSpend: true as boolean | undefined,
  canPause: true as boolean | undefined,
  detail: undefined as unknown,
  plans: [] as unknown[],
  tiktokSetAd: vi.fn(),
  performance: vi.fn(),
}));

vi.mock("@/hooks/use-business-zone", () => ({ useBusinessZone: () => "Asia/Kolkata", useCampaignZone: () => { const z: string | undefined = "Asia/Kolkata"; return { zone: z, status: z ? "ready" : "loading", retry: () => undefined }; } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, replace: () => {} }), usePathname: () => "/x", useSearchParams: () => new URLSearchParams(`tab=${h.tab}`) }));
vi.mock("@/hooks/use-can-spend", () => ({ useCanSpend: () => h.canSpend }));
vi.mock("./use-can-pause", async (orig) => ({ ...(await orig<typeof import("./use-can-pause")>()), useCanPause: () => h.canPause }));
vi.mock("@/hooks/use-channel-settings-spec", () => ({ useChannelSettingsSpec: () => ({ spec: {}, isPending: false, isError: false, refetch: () => undefined }) }));
vi.mock("./use-campaign-detail", () => ({ useCampaignDetail: () => ({ kind: "ready", detail: h.detail, refetch: () => undefined }) }));
vi.mock("./use-plan-drafts", () => ({ useStartedPlans: () => ({ plans: h.plans, ready: true }) }));
vi.mock("@/components/console/tabs-strip", () => ({ TabsStrip: () => null }));
vi.mock("@/components/console/window-picker", () => ({ WindowPicker: () => null, useWindow: () => ({ from: "2026-11-10", to: "2026-12-07", label: "Last 28 days" }) }));
vi.mock("@/lib/api/campaign-performance", () => ({ campaignPerformanceApi: { read: (...a: unknown[]) => h.performance(...a) } }));
vi.mock("@/lib/api/meta-ads", () => ({ metaAdsApi: { insights: async () => [], insightsByLevel: async () => [], setStatus: async () => ({}) } }));
vi.mock("@/lib/api/google-ads", () => ({ googleAdsApi: { setAdStatus: async () => ({}), setStatus: async () => undefined } }));
vi.mock("@/lib/api/linkedin-ads", () => ({ linkedInAdsApi: { setStatus: async () => undefined } }));
vi.mock("@/lib/api/x-ads", () => ({ xAdsApi: { setCampaignStatus: async () => undefined } }));
vi.mock("@/lib/api/tiktok-ads", () => ({ tiktokAdsApi: { setStatus: async () => undefined, setAdStatus: (...a: unknown[]) => h.tiktokSetAd(...a) } }));
vi.mock("@/lib/api/campaign-edit", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/campaign-edit")>()),
  campaignEditApi: { writable: async () => ({ channel: "x", settings: [], editable: true }), save: async () => ({}), changes: async () => ({ entries: [], more: false }), undo: async () => ({}) },
}));

const { CampaignEditScreen } = await import("./campaign-edit-screen");

let root: Root | undefined;
const flush = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
async function mount() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(<QueryClientProvider client={qc}><CampaignEditScreen id="c1" /></QueryClientProvider>); });
  await flush();
}
const text = () => document.body.textContent ?? "";
const button = (name: RegExp) => [...document.querySelectorAll("button")].find((b) => name.test(b.getAttribute("aria-label") ?? b.textContent ?? "")) as HTMLButtonElement | undefined;
const detail = (over: Record<string, unknown> = {}) => ({ channel: "tiktok", id: "c1", name: "Hampers", status: "active", currency: "INR", current: { name: "Hampers", dailyBudget: 500 }, adsListed: true, ads: [], ...over });

beforeAll(() => { HTMLElement.prototype.showPopover ??= function () {}; HTMLElement.prototype.hidePopover ??= function () {}; Element.prototype.getAnimations ??= () => []; });
beforeEach(() => { h.tab = "ads"; h.canSpend = true; h.canPause = true; h.plans = []; h.tiktokSetAd.mockReset().mockResolvedValue({}); h.performance.mockReset().mockResolvedValue({ currency: "INR", totals: { spend: 100, impressions: 10, clicks: 2, conversions: 3 } }); });
afterEach(() => { act(() => root?.unmount()); document.body.replaceChildren(); root = undefined; });

describe("TikTok per-ad actions", () => {
  const ads = [{ id: "a1", name: "Running ad", status: "active" }, { id: "a2", name: "Stopped ad", status: "paused" }];
  it("★Pause goes to TikTok's ad route for that ad", async () => {
    h.detail = detail({ ads });
    await mount();
    await act(async () => { button(/tiktok pause ad running ad/i)!.click(); });
    await flush();
    expect(h.tiktokSetAd).toHaveBeenCalledWith("c1", "a1", "PAUSED");
  });
  it("★Resume carries data-agent-confirm, asks first in a dialog, and only the confirm sends it", async () => {
    h.detail = detail({ ads });
    await mount();
    const resume = button(/tiktok resume ad stopped ad/i)!;
    expect(resume.getAttribute("data-agent-confirm")).toMatch(/Resume the ad Stopped ad/);
    await act(async () => { resume.click(); });
    await flush();
    expect(h.tiktokSetAd).not.toHaveBeenCalled();
    expect(text()).toContain("Resume Stopped ad?");
    await act(async () => { button(/^resume ad$/i)!.click(); });
    await flush();
    expect(h.tiktokSetAd).toHaveBeenCalledWith("c1", "a2", "ACTIVE");
  });
  it("★a viewer sees Pause off with the role note; resuming still needs the owner or an admin", async () => {
    h.canPause = false; h.canSpend = false;
    h.detail = detail({ ads });
    await mount();
    expect(button(/tiktok pause ad running ad/i)!.disabled).toBe(true);
    expect(text()).toContain("Viewers can't pause an ad");
    expect(text()).not.toContain("Anyone can pause");
    expect(text()).toContain("Resuming an ad spends, so it needs the owner or an admin.");
  });
  it("an editor can pause", async () => {
    h.canPause = true; h.canSpend = false;
    h.detail = detail({ ads });
    await mount();
    expect(button(/tiktok pause ad running ad/i)!.disabled).toBe(false);
    expect(text()).not.toContain("Viewers can't pause");
  });
});

describe("more ads than the page lists", () => {
  it("★says so when TikTok has more than the first 100, and says nothing otherwise", async () => {
    h.detail = detail({ ads: [{ id: "a1", name: "Ad", status: "active" }], adsMore: true });
    await mount();
    expect(document.querySelector("[data-slot=ads-more]")?.textContent).toBe("Showing the first 100 ads. See the rest in TikTok Ads Manager.");
    act(() => root?.unmount());
    document.body.replaceChildren();
    h.detail = detail({ ads: [{ id: "a1", name: "Ad", status: "active" }] });
    await mount();
    expect(document.querySelector("[data-slot=ads-more]")).toBeNull();
  });
});

describe("X has no per-ad pause, and says so", () => {
  it("★shows the note on X's Ads tab only, with no Pause or Resume", async () => {
    h.detail = detail({ channel: "x", ads: [{ id: "x1", name: "Post 1", status: "active" }] });
    await mount();
    expect(document.querySelector("[data-slot=x-no-ad-pause]")?.textContent).toContain("X pauses ads by the group they sit in");
    expect(button(/pause ad/i)).toBeUndefined();
    act(() => root?.unmount());
    document.body.replaceChildren();
    h.detail = detail({ channel: "tiktok", ads: [{ id: "a1", name: "Ad", status: "active" }] });
    await mount();
    expect(document.querySelector("[data-slot=x-no-ad-pause]")).toBeNull();
  });
});

describe("Overview", () => {
  const plan = (result?: unknown) => ({ id: "p1", name: "Hampers plan", status: "started", ...(result ? { result } : {}), start: { at: "x", outcome: "all_started", channels: [{ channel: "tiktok", state: "started", campaignId: "c1" }] } });
  it("★shows how the plan ended on the campaign's Overview, and nothing when the plan has no result", async () => {
    h.tab = "overview";
    h.detail = detail();
    h.plans = [plan({ at: "2026-12-21T00:00:00Z", currency: "INR", spend: 9000, summary: "It ran its 15 days." })];
    await mount();
    expect(text()).toContain("How it ended");
    expect(text()).toContain("It ran its 15 days.");
    act(() => root?.unmount());
    document.body.replaceChildren();
    h.plans = [plan()];
    await mount();
    expect(text()).not.toContain("How it ended");
  });
  it("★the Results and Cost per result tiles say whose count they are", async () => {
    h.tab = "overview";
    h.detail = detail({ objective: "Website traffic" });
    await mount();
    expect(text()).toContain("Counted by TikTok for website traffic");
  });
});
