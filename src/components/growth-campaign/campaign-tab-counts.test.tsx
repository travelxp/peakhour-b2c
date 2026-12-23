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

/** CAMPDET: the tab strip (the real one) counts the ads, and says "100+" when the channel has more than the page lists. */
const tabNames = () => [...document.querySelectorAll("[role=tab], [data-slot=tabs-strip] a, nav a, button")].map((n) => n.textContent ?? "").filter((t) => /^Ads/.test(t.trim()));

describe("the Ads tab count", () => {
  const ads = [{ id: "a1", name: "One", status: "active" }, { id: "a2", name: "Two", status: "paused" }];
  it("★counts the listed ads", async () => {
    h.detail = detail({ ads });
    await mount();
    expect(tabNames().join("|")).toMatch(/Ads\s*2(?!\+)/);
  });
  it("★says 100+ when the channel holds more than the page lists", async () => {
    h.detail = detail({ ads: Array.from({ length: 100 }, (_v, i) => ({ id: `a${i}`, name: `Ad ${i}`, status: "active" })), adsMore: true });
    await mount();
    expect(tabNames().join("|")).toMatch(/Ads\s*100\+/);
  });
  it("★never says 0+: a list that is cut short but shows nothing has no count", async () => {
    h.detail = detail({ ads: [], adsMore: true });
    await mount();
    expect(tabNames().join("|")).not.toMatch(/Ads\s*0/);
    expect(tabNames().join("|")).not.toMatch(/Ads\s*\d+\+/);
  });
});

describe("Resume on the campaign header", () => {
  const resume = () => button(/^Resume$/);
  it("★an X draft (not started) offers Resume, as a paused one does", async () => {
    h.tab = "overview";
    h.detail = detail({ channel: "x", status: "draft" });
    await mount();
    expect(resume()).toBeDefined();
  });
  it.each([["paused"], ["DISABLE"], ["in_process"], ["disapproved"], ["with_issues"], ["some_new_state"]])("a %s campaign offers Resume", async (status) => {
    h.tab = "overview";
    h.detail = detail({ status });
    await mount();
    expect(resume()).toBeDefined();
  });
  it.each([["archived"], ["completed"], ["active"]])("a %s campaign does not", async (status) => {
    h.tab = "overview";
    h.detail = detail({ status });
    await mount();
    expect(resume()).toBeUndefined();
  });
});
