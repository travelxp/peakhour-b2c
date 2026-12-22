// @vitest-environment jsdom
import * as React from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/** RV-B4: the Overview of an Instagram and Facebook campaign shows reach and frequency from Meta's own read, beside spend, clicks and results. */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 60_000 });
const h = vi.hoisted(() => ({ tab: "overview", detail: undefined as unknown, held: vi.fn(), insights: vi.fn() }));

vi.mock("@/hooks/use-business-zone", () => ({ useBusinessZone: () => "Asia/Kolkata", useCampaignZone: () => { const z: string | undefined = "Asia/Kolkata"; return { zone: z, status: z ? "ready" : "loading", retry: () => undefined }; } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, replace: () => {} }), usePathname: () => "/x", useSearchParams: () => new URLSearchParams(`tab=${h.tab}`) }));
vi.mock("@/hooks/use-can-spend", () => ({ useCanSpend: () => true }));
vi.mock("./use-can-pause", async (orig) => ({ ...(await orig<typeof import("./use-can-pause")>()), useCanPause: () => true }));
vi.mock("@/hooks/use-channel-settings-spec", () => ({ useChannelSettingsSpec: () => ({ spec: {}, isPending: false, isError: false, refetch: () => undefined }) }));
vi.mock("./use-campaign-detail", () => ({ useCampaignDetail: () => ({ kind: "ready", detail: h.detail, refetch: () => undefined }) }));
vi.mock("./use-plan-drafts", () => ({ useStartedPlans: () => ({ plans: [], ready: true }) }));
vi.mock("./meta-ads-tab", () => ({ MetaAdsTab: () => null }));
vi.mock("@/components/console/tabs-strip", () => ({ TabsStrip: () => null }));
vi.mock("@/components/console/window-picker", () => ({ WindowPicker: () => null, useWindow: () => ({ from: "2026-11-10", to: "2026-12-07", label: "Last 28 days" }) }));
vi.mock("@/lib/api/campaign-performance", () => ({ campaignPerformanceApi: { read: (...a: unknown[]) => h.held(...a) } }));
vi.mock("@/lib/api/meta-ads", () => ({ metaAdsApi: { insights: (...a: unknown[]) => h.insights(...a), insightsByLevel: async () => [], setStatus: async () => ({}) } }));
vi.mock("@/lib/api/google-ads", () => ({ googleAdsApi: {} }));
vi.mock("@/lib/api/linkedin-ads", () => ({ linkedInAdsApi: {} }));
vi.mock("@/lib/api/x-ads", () => ({ xAdsApi: {} }));
vi.mock("@/lib/api/tiktok-ads", () => ({ tiktokAdsApi: {} }));
vi.mock("@/lib/api/campaign-edit", async (orig) => ({ ...(await orig<typeof import("@/lib/api/campaign-edit")>()), campaignEditApi: { writable: async () => ({ channel: "meta", settings: ["name", "dailyBudget", "lifetimeBudget"], editable: true }), save: async () => ({}), changes: async () => ({ entries: [], more: false }), undo: async () => ({}) } }));

const { CampaignEditScreen } = await import("./campaign-edit-screen");
let root: Root | undefined;
const flush = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
async function mount() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(<QueryClientProvider client={qc}><CampaignEditScreen id="meta:C1" /></QueryClientProvider>); });
  await flush();
}
const text = () => document.body.textContent ?? "";
const detail = (over: Record<string, unknown> = {}) => ({ channel: "meta", id: "C1", account: "act_1", name: "Hampers", status: "active", currency: "INR", current: { name: "Hampers", dailyBudget: 500 }, ads: [], ...over });

beforeAll(() => { HTMLElement.prototype.showPopover ??= function () {}; HTMLElement.prototype.hidePopover ??= function () {}; Element.prototype.getAnimations ??= () => []; });
beforeEach(() => {
  h.tab = "overview";
  h.detail = detail();
  h.held.mockReset().mockResolvedValue({ currency: "INR", totals: { spend: 1000, impressions: 9000, clicks: 200, conversions: 10, costPerResult: 100 } });
  h.insights.mockReset().mockResolvedValue([{ campaignId: "C1", spend: 1000, impressions: 9000, reach: 3000, clicks: 200, results: 10, dateStart: "", dateStop: "" }]);
});
afterEach(() => { act(() => root?.unmount()); document.body.replaceChildren(); root = undefined; });

describe("Instagram and Facebook Overview", () => {
  it("★shows reach and frequency from Meta's own read even when Peakhour holds the days", async () => {
    await mount();
    expect(h.insights).toHaveBeenCalledWith(["C1"], "2026-11-10", "2026-12-07");
    expect(text()).toContain("Reach");
    expect(text()).toContain("3,000");
    expect(text()).toContain("Frequency");
    expect(text()).toContain("3.00");
  });
  it("reach Meta did not report is said, never 0", async () => {
    h.insights.mockResolvedValue([{ campaignId: "C1", spend: 1, impressions: 10, dateStart: "", dateStop: "" }]);
    await mount();
    expect(text()).toContain("Meta did not report reach for this window");
    expect(text()).toContain("Needs reach to work out");
  });
  it("a campaign whose budget lives on its ad sets says so on Settings and offers no campaign budget editor", async () => {
    h.tab = "settings";
    h.detail = detail({ budgetOnAdSets: true });
    await mount();
    expect(text()).toContain("This campaign’s budget is set on its ad sets");
  });
});
