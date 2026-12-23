// @vitest-environment jsdom
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({
  sync: vi.fn(),
  tab: "overview",
  canSpend: true as boolean | undefined,
  detail: undefined as unknown,
  plans: [] as unknown[],
  writable: ["name", "dailyBudget"] as string[],
  performance: vi.fn(),
  save: vi.fn(),
  setStatus: vi.fn(),
  setAdStatus: vi.fn(),
  adInsights: vi.fn(),
  changes: [] as unknown[],
  spec: undefined as unknown,
}));

vi.mock("@/hooks/use-business-zone", () => ({ useBusinessZone: () => "Asia/Kolkata", useCampaignZone: () => { const z: string | undefined = "Asia/Kolkata"; return { zone: z, status: z ? "ready" : "loading", retry: () => undefined }; } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, replace: () => {} }), usePathname: () => "/x", useSearchParams: () => new URLSearchParams(`tab=${h.tab}`) }));
vi.mock("@/hooks/use-can-spend", () => ({ useCanSpend: () => h.canSpend }));
vi.mock("./use-can-pause", async (orig) => ({ ...(await orig<typeof import("./use-can-pause")>()), useCanPause: () => true }));
vi.mock("@/hooks/use-channel-settings-spec", () => ({ useChannelSettingsSpec: () => ({ spec: h.spec, isPending: false, isError: false, refetch: () => undefined }) }));
vi.mock("./use-campaign-detail", () => ({ useCampaignDetail: () => ({ kind: "ready", detail: h.detail, refetch: () => undefined }) }));
vi.mock("./use-plan-drafts", () => ({ useStartedPlans: () => ({ plans: h.plans, ready: true }) }));
vi.mock("@/components/console/tabs-strip", () => ({ TabsStrip: () => null }));
vi.mock("@/components/console/window-picker", () => ({ WindowPicker: () => null, useWindow: () => ({ from: "2026-11-10", to: "2026-12-07", label: "Last 28 days" }) }));
vi.mock("./setting-editors", () => ({
  SettingEditor: ({ row, onChange }: { row: { key: string }; onChange: (v: unknown) => void }) => <button type="button" data-testid={`editor-${row.key}`} onClick={() => onChange([`new ${row.key}`])}>set {row.key}</button>,
}));
vi.mock("@/lib/api/campaign-performance", () => ({ campaignPerformanceApi: { read: (...a: unknown[]) => h.performance(...a) } }));
vi.mock("@/lib/api/meta-ads", () => ({ metaAdsApi: { insights: async () => [], insightsByLevel: (...a: unknown[]) => h.adInsights(...a), setStatus: (...a: unknown[]) => h.setStatus(...a) } }));
vi.mock("@/lib/api/google-ads", () => ({ googleAdsApi: { setAdStatus: (...a: unknown[]) => h.setAdStatus(...a), setStatus: async () => undefined } }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }));
vi.mock("@/lib/api/linkedin-ads", () => ({ linkedInAdsApi: { setStatus: async () => undefined, syncCampaign: (...a: unknown[]) => h.sync(...a) } }));
vi.mock("@/lib/api/x-ads", () => ({ xAdsApi: { setCampaignStatus: async () => undefined } }));
vi.mock("@/lib/api/tiktok-ads", () => ({ tiktokAdsApi: { setStatus: async () => undefined } }));
vi.mock("@/lib/api/campaign-edit", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/campaign-edit")>()),
  campaignEditApi: { writable: async () => ({ channel: "x", settings: h.writable, editable: true }), save: (...a: unknown[]) => h.save(...a), changes: async () => ({ entries: h.changes, more: false }), undo: async () => ({}) },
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
const row = (key: string, label: string) => ({ key, group: "Audience", label, type: "text_list", default: null, startText: "Not used", availability: "editable", flags: [], editableLive: true, liveKeys: ["targeting"] });

beforeEach(() => {
  h.tab = "settings"; h.canSpend = true; h.writable = ["name", "targeting"]; h.changes = [];
  h.save.mockReset().mockResolvedValue({ applied: [], relearn: { will: false, reasons: [] }, dryRun: true });
  h.detail = { channel: "linkedin", id: "c1", name: "Hampers", status: "active", currency: "INR", current: { name: "Hampers" }, ads: [] };
  h.plans = [{ id: "p1", name: "Plan", status: "started", start: { at: "2026-12-05T00:00:00Z", outcome: "all_started", channels: [{ channel: "linkedin", state: "started", campaignId: "c1" }] }, channelSettings: { linkedin: { job_titles: ["Marketing Manager"], industries: ["Software Development"] } } }];
  h.spec = { linkedin: { key: "linkedin", label: "LinkedIn", logos: ["linkedin"], manager: "LinkedIn Campaign Manager", available: true, groups: ["Audience"], rows: [row("job_titles", "Job titles"), row("industries", "Company industries"), row("industries_exclude", "Company industries, leave out")] } };
});
afterEach(() => { act(() => root?.unmount()); document.body.replaceChildren(); root = undefined; });

describe("★RG-L-02 LinkedIn's audience rows are one `targeting` change", () => {
  it("two audience rows edited together are sent as ONE targeting object holding every row, not a raw row value each", async () => {
    await mount();
    await act(async () => { button(/change job titles/i)!.click(); });
    await act(async () => { (document.querySelector("[data-testid=editor-job_titles]") as HTMLElement).click(); });
    await act(async () => { button(/change company industries, leave out/i)!.click(); });
    await act(async () => { (document.querySelector("[data-testid=editor-industries_exclude]") as HTMLElement).click(); });
    expect(text()).toContain("2 changes not saved yet");
    await act(async () => { button(/review and save/i)!.click(); });
    await flush();
    const sent = h.save.mock.calls[0]![2] as { changes: Array<{ setting: string; from: unknown; to: unknown }> };
    expect(sent.changes).toHaveLength(1);
    expect(sent.changes[0]).toEqual({
      setting: "targeting",
      from: { include: { titles: ["Marketing Manager"], industries: ["Software Development"] } },
      to: { include: { titles: ["new job_titles"], industries: ["Software Development"] }, exclude: { industries: ["new industries_exclude"] } },
    });
  });
  it("the audience the campaign holds is the last saved targeting change, over the plan's values", async () => {
    h.changes = [{ id: "e1", source: "person", kind: "edit", at: "2026-12-06T10:00:00Z", mine: true, changes: [{ setting: "targeting", label: "Audience", from: null, to: { include: { titles: ["Director"] } } }], relearn: false, partial: false, undone: false, undoable: false }];
    await mount();
    await act(async () => { button(/change company industries$/i)!.click(); });
    await act(async () => { (document.querySelector("[data-testid=editor-industries]") as HTMLElement).click(); });
    await act(async () => { button(/review and save/i)!.click(); });
    await flush();
    const sent = h.save.mock.calls[0]![2] as { changes: Array<{ to: unknown; from: unknown }> };
    expect(sent.changes[0]!.from).toEqual({ include: { titles: ["Director"] } });
    expect(sent.changes[0]!.to).toEqual({ include: { titles: ["Director"], industries: ["new industries"] } });
  });
});

describe("★RG-L-03 LinkedIn bidding on a running campaign", () => {
  beforeEach(() => {
    h.writable = ["name", "bidding"];
    h.detail = { channel: "linkedin", id: "c1", name: "Hampers", status: "active", currency: "INR", current: { name: "Hampers", bidding: { mode: "COST_CAP", amount: 100 } }, ads: [] };
    h.spec = { linkedin: { key: "linkedin", label: "LinkedIn", logos: ["linkedin"], manager: "LinkedIn Campaign Manager", available: true, groups: ["Campaign"], rows: [
      { key: "bidding", group: "Campaign", label: "Bidding", type: "enum", default: null, startText: "Maximum delivery", availability: "editable", flags: ["learn"], editableLive: true, liveKeys: ["bidding"], options: [{ value: "MAXIMUM_DELIVERY", label: "Maximum delivery" }, { value: "COST_CAP", label: "Cost cap" }] },
    ] } };
  });
  it("opens LinkedIn's own mode and amount controls, shows the bid it holds, and never says Google", async () => {
    await mount();
    expect(text()).toContain("Cost cap, ₹100");
    await act(async () => { button(/change bidding/i)!.click(); });
    expect(document.body.innerHTML).toMatch(/bidding mode/i);
    expect(document.querySelector("input")).not.toBeNull();
    expect(text()).not.toContain("Google");
  });
  it("a campaign Peakhour did not build says LinkedIn has not reported its bidding", async () => {
    h.detail = { channel: "linkedin", id: "c1", name: "Hampers", status: "active", currency: "INR", current: { name: "Hampers" }, ads: [] };
    await mount();
    await act(async () => { button(/change bidding/i)!.click(); });
    expect(text()).toContain("LinkedIn has not reported this campaign");
    expect(text()).not.toContain("Google");
  });
});

describe("★RG-P-10 the Ads tab does not claim what it did not ask", () => {
  beforeEach(() => { h.tab = "ads"; });
  it("a channel whose ads were not read says they are not listed here, not that it reported none", async () => {
    h.detail = { channel: "tiktok", id: "c1", name: "T", status: "active", current: { name: "T" }, ads: [], adsListed: false };
    await mount();
    expect(text()).toContain("Ads are not listed here");
    expect(text()).not.toContain("reported no ads");
  });
  it("★★'spend not read yet' offers a Refresh that runs the LinkedIn sync for THIS campaign (never ₹0)", async () => {
    h.sync.mockReset().mockResolvedValue({ performance: { spend: 12 } });
    h.detail = { channel: "linkedin", id: "c1", name: "L", status: "active", current: { name: "L" }, ads: [], spendUnread: true };
    await mount();
    expect(text()).toContain("spend not read yet");
    expect(text()).not.toContain("₹0");
    const refresh = [...document.querySelectorAll("button")].find((b) => b.textContent === "Refresh");
    expect(refresh).toBeTruthy();
    await act(async () => { refresh!.click(); });
    expect(h.sync).toHaveBeenCalledWith("c1");
  });
  it("★★round 16: the page's Refresh uses the shared sync: a refused reconnect answers with the Reconnect action, not the raw message", async () => {
    const { ApiError } = await import("@/lib/api");
    h.sync.mockReset().mockRejectedValue(new ApiError("NEEDS_REAUTH", "raw api words", 401));
    h.detail = { channel: "linkedin", id: "c1", name: "L", status: "active", current: { name: "L" }, ads: [], spendUnread: true };
    await mount();
    const refresh = [...document.querySelectorAll("button")].find((b) => b.textContent === "Refresh");
    await act(async () => { refresh!.click(); });
    const { toast } = await import("sonner");
    expect(vi.mocked(toast.error)).toHaveBeenCalledWith(expect.stringContaining("reconnect"), expect.objectContaining({ action: expect.anything() }));
  });
  it("a LinkedIn ad is never shown with the campaign's status as its own", async () => {
    h.detail = { channel: "linkedin", id: "c1", name: "L", status: "active", current: { name: "L" }, ads: [{ id: "u1", name: "Ad", status: "unknown", statusUnknown: true }] };
    await mount();
    expect(text()).toContain("Status is shown in LinkedIn Campaign Manager");
    expect(document.querySelector("[data-ad-id=u1]")!.textContent).not.toContain("Running");
  });
});
