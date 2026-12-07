// @vitest-environment jsdom
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({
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

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, replace: () => {} }), usePathname: () => "/x", useSearchParams: () => new URLSearchParams(`tab=${h.tab}`) }));
vi.mock("@/hooks/use-can-spend", () => ({ useCanSpend: () => h.canSpend }));
vi.mock("@/hooks/use-channel-settings-spec", () => ({ useChannelSettingsSpec: () => ({ spec: h.spec, isPending: false, isError: false, refetch: () => undefined }) }));
vi.mock("./use-campaign-detail", () => ({ useCampaignDetail: () => ({ kind: "ready", detail: h.detail, refetch: () => undefined }) }));
vi.mock("./use-plan-drafts", () => ({ useStartedPlans: () => ({ plans: h.plans, ready: true }) }));
vi.mock("@/components/console/tabs-strip", () => ({ TabsStrip: () => null }));
vi.mock("@/components/console/window-picker", () => ({ WindowPicker: () => null, useWindow: () => ({ from: "2026-11-10", to: "2026-12-07", label: "Last 28 days" }) }));
vi.mock("./setting-editors", () => ({
  SettingEditor: ({ onChange }: { onChange: (v: unknown) => void }) => <button type="button" data-testid="editor" onClick={() => onChange(7)}>set 7</button>,
}));
vi.mock("@/lib/api/campaign-performance", () => ({ campaignPerformanceApi: { read: (...a: unknown[]) => h.performance(...a) } }));
vi.mock("@/lib/api/meta-ads", () => ({ metaAdsApi: { insights: async () => [], insightsByLevel: (...a: unknown[]) => h.adInsights(...a), setStatus: (...a: unknown[]) => h.setStatus(...a) } }));
vi.mock("@/lib/api/google-ads", () => ({ googleAdsApi: { setAdStatus: (...a: unknown[]) => h.setAdStatus(...a), setStatus: async () => undefined } }));
vi.mock("@/lib/api/linkedin-ads", () => ({ linkedInAdsApi: { setStatus: async () => undefined } }));
vi.mock("@/lib/api/x-ads", () => ({ xAdsApi: { setCampaignStatus: async () => undefined } }));
vi.mock("@/lib/api/tiktok-ads", () => ({ tiktokAdsApi: { setStatus: async () => undefined } }));
vi.mock("@/lib/api/campaign-edit", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/campaign-edit")>()),
  campaignEditApi: { writable: async () => ({ channel: "x", settings: h.writable, editable: true }), save: (...a: unknown[]) => h.save(...a), changes: async () => h.changes, undo: async () => ({}) },
}));

const { CampaignEditScreen, planOf } = await import("./campaign-edit-screen");
const { ApiError } = await import("@/lib/api");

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
const detail = (over: Record<string, unknown> = {}) => ({ channel: "linkedin", id: "c1", name: "Hampers", status: "active", currency: "INR", current: { name: "Hampers", dailyBudget: 500 }, ads: [], ...over });

beforeEach(() => {
  h.tab = "overview"; h.canSpend = true; h.plans = []; h.writable = ["name", "dailyBudget"]; h.changes = [];
  h.performance.mockReset(); h.save.mockReset().mockResolvedValue({ applied: [], relearn: { will: false, reasons: [] }, dryRun: true });
  h.setStatus.mockReset().mockResolvedValue({}); h.setAdStatus.mockReset().mockResolvedValue({}); h.adInsights.mockReset().mockResolvedValue([]);
  h.detail = detail();
  h.spec = { linkedin: { key: "linkedin", label: "LinkedIn", logos: ["linkedin"], manager: "LinkedIn Campaign Manager", available: true, groups: ["Delivery"], rows: [
    { key: "frequency", group: "Delivery", label: "Frequency cap", type: "number", default: null, startText: "No cap", availability: "editable", flags: [], editableLive: true, liveKeys: ["frequencyCap"] },
    { key: "budget", group: "Delivery", label: "Budget", type: "money", default: null, startText: "Plan budget", availability: "editable", flags: [], editableLive: true, liveKeys: ["dailyBudget"] },
  ] } };
});
afterEach(() => { act(() => root?.unmount()); document.body.replaceChildren(); root = undefined; });

describe("Overview reads the api's held days for every channel", () => {
  it("★a LinkedIn campaign shows its figures (not 'not read for this channel yet') with the newest day named", async () => {
    h.performance.mockResolvedValue({ found: true, campaignRowId: "r", currency: "INR", from: "2026-11-10", to: "2026-12-07", daysHeld: 5, asOf: "2026-12-06", days: [], totals: { impressions: 12000, clicks: 300, spend: 450, ctr: 0.025, cpc: 1.5, conversions: 9, costPerResult: 50 } });
    await mount();
    expect(h.performance).toHaveBeenCalledWith("linkedin", "c1", "2026-11-10", "2026-12-07");
    expect(text()).toContain("12,000");
    expect(text()).toContain("2.50%");
    expect(text()).toContain("held by Peakhour · up to 2026-12-06");
    expect(text()).not.toContain("not read for this channel yet");
  });
  it("a channel that does not measure results says so; it never shows zero", async () => {
    h.performance.mockResolvedValue({ found: true, campaignRowId: "r", from: "a", to: "b", daysHeld: 1, days: [], totals: { impressions: 10, clicks: 1, spend: 2 } });
    await mount();
    expect(text()).toContain("does not report results for this campaign");
    expect(text()).toContain("Needs results to work out");
  });
  it("a campaign Peakhour holds no days for (404) says so and is not an error state", async () => {
    h.performance.mockRejectedValue(new ApiError("NOT_FOUND", "none", 404));
    await mount();
    expect(text()).toContain("Peakhour holds no figures for this campaign");
    expect(text()).not.toContain("could not be read");
  });
});

describe("Settings from the spec", () => {
  beforeEach(() => { h.tab = "settings"; });
  it("★a row the api lists as writable now gets its own editor, saved with what the plan started it with as 'what it was'", async () => {
    h.writable = ["name", "dailyBudget", "frequencyCap"];
    h.plans = [{ id: "p1", name: "Hampers plan", status: "started", start: { at: "2026-12-05T00:00:00Z", outcome: "all_started", channels: [{ channel: "linkedin", state: "started", campaignId: "c1" }] }, channelSettings: { linkedin: { frequency: 3 } } }];
    await mount();
    expect(text()).toContain("As started");
    await act(async () => { button(/change frequency cap/i)!.click(); });
    await act(async () => { (document.querySelector("[data-testid=editor]") as HTMLElement).click(); });
    expect(text()).toContain("1 change not saved yet");
    await act(async () => { button(/review and save/i)!.click(); });
    await flush();
    expect(h.save).toHaveBeenCalledWith("linkedin", "c1", expect.objectContaining({ dryRun: true, changes: [{ setting: "frequencyCap", from: 3, to: 7 }] }));
  });
  it("★'what it was' is the newest saved change for that setting, not the plan's value (the plan said 3, a later save made it 5)", async () => {
    h.writable = ["name", "dailyBudget", "frequencyCap"];
    h.plans = [{ id: "p1", name: "Hampers plan", status: "started", start: { at: "2026-12-05T00:00:00Z", outcome: "all_started", channels: [{ channel: "linkedin", state: "started", campaignId: "c1" }] }, channelSettings: { linkedin: { frequency: 3 } } }];
    h.changes = [
      { id: "e2", source: "person", kind: "edit", at: "2026-12-06T10:00:00Z", mine: true, changes: [{ setting: "frequencyCap", label: "Frequency cap", from: 3, to: 5 }], relearn: false, partial: false, undone: false, undoable: false },
      { id: "e1", source: "person", kind: "edit", at: "2026-12-05T10:00:00Z", mine: true, changes: [{ setting: "frequencyCap", label: "Frequency cap", from: 2, to: 3 }], relearn: false, partial: false, undone: false, undoable: false },
    ];
    await mount();
    await flush();
    expect(text()).toContain("As last changed");
    await act(async () => { button(/change frequency cap/i)!.click(); });
    await act(async () => { (document.querySelector("[data-testid=editor]") as HTMLElement).click(); });
    await act(async () => { button(/review and save/i)!.click(); });
    await flush();
    expect(h.save).toHaveBeenCalledWith("linkedin", "c1", expect.objectContaining({ dryRun: true, changes: [{ setting: "frequencyCap", from: 5, to: 7 }] }));
  });
  it("★a key the api does not list is not editable: the row reads 'Change in the ads manager'", async () => {
    h.writable = ["name"];
    await mount();
    expect(button(/change frequency cap/i)).toBeUndefined();
    expect(text()).toContain("Change in LinkedIn Campaign Manager");
  });
  it("the page's own budget editor follows the api's list too", async () => {
    h.writable = ["name"];
    await mount();
    expect(button(/change budget/i)).toBeUndefined();
    document.body.replaceChildren();
    act(() => root?.unmount());
    h.writable = ["name", "dailyBudget"];
    await mount();
    expect(button(/change budget/i)).toBeDefined();
  });
  it("a campaign not started from a plan says its value is not recorded here, and still saves with 'what it was' null", async () => {
    h.writable = ["frequencyCap"];
    await mount();
    expect(text()).toContain("not started from a plan Peakhour holds");
    await act(async () => { button(/change frequency cap/i)!.click(); });
    await act(async () => { (document.querySelector("[data-testid=editor]") as HTMLElement).click(); });
    await act(async () => { button(/review and save/i)!.click(); });
    await flush();
    expect(h.save).toHaveBeenCalledWith("linkedin", "c1", expect.objectContaining({ changes: [{ setting: "frequencyCap", from: null, to: 7 }] }));
  });
  it("only the owner or an admin can save a change", async () => {
    h.canSpend = false;
    h.writable = ["frequencyCap"];
    await mount();
    await act(async () => { button(/change frequency cap/i)!.click(); });
    await act(async () => { (document.querySelector("[data-testid=editor]") as HTMLElement).click(); });
    expect(button(/review and save/i)!.disabled).toBe(true);
  });
});

describe("Ads", () => {
  beforeEach(() => { h.tab = "ads"; });
  it("Meta: each ad shows its own status and figures, and one ad can be paused by anyone", async () => {
    h.canSpend = false;
    h.detail = detail({ channel: "meta", ads: [{ id: "a1", name: "Hamper photo", status: "active" }, { id: "a2", name: "Old ad", status: "paused" }] });
    h.adInsights.mockResolvedValue([{ adId: "a1", spend: 120, clicks: 40, results: 3, campaignId: "c1", dateStart: "x", dateStop: "y" }]);
    await mount();
    expect(text()).toContain("Hamper photo");
    expect(text()).toContain("40 clicks");
    await act(async () => { button(/meta pause ad hamper photo/i)!.click(); });
    await flush();
    expect(h.setStatus).toHaveBeenCalledWith("ad", "a1", "PAUSED");
    // resuming spends: disabled for a member who is not an owner or admin, with the reason
    expect(button(/meta resume ad old ad/i)!.disabled).toBe(true);
    expect(text()).toContain("Resuming an ad spends");
  });
  it("★Meta: resuming asks first, and only then calls the ad route", async () => {
    h.detail = detail({ channel: "meta", ads: [{ id: "a2", name: "Old ad", status: "paused" }] });
    await mount();
    await act(async () => { button(/meta resume ad old ad/i)!.click(); });
    expect(h.setStatus).not.toHaveBeenCalled();
    await act(async () => { button(/^resume ad$/i)!.click(); });
    await flush();
    expect(h.setStatus).toHaveBeenCalledWith("ad", "a2", "ACTIVE");
  });
  it("Google pauses an ad through its own ad route; LinkedIn lists its ads read-only", async () => {
    h.detail = detail({ channel: "google", ads: [{ id: "g1", name: "RSA", status: "enabled" }] });
    await mount();
    await act(async () => { button(/google pause ad rsa/i)!.click(); });
    await flush();
    expect(h.setAdStatus).toHaveBeenCalledWith("c1", "g1", "PAUSED");
    act(() => root?.unmount());
    document.body.replaceChildren();
    h.detail = detail({ ads: [{ id: "u1", name: "Sponsored post", status: "active" }] });
    await mount();
    expect(text()).toContain("Sponsored post");
    expect(button(/pause ad/i)).toBeUndefined();
    expect(text()).toContain("changed in LinkedIn Campaign Manager");
  });
});

describe("Changes", () => {
  beforeEach(() => { h.tab = "changes"; });
  it("★on any channel the Changes tab says which plan the campaign started from", async () => {
    h.plans = [{ id: "p1", name: "Hampers plan", status: "started", start: { at: "2026-12-05T10:00:00Z", outcome: "all_started", channels: [{ channel: "linkedin", state: "started", campaignId: "c1" }] } }];
    await mount();
    expect(text()).toContain("Started from the plan Hampers plan");
    expect(text()).toContain("No changes yet");
  });
});

describe("planOf", () => {
  const p = (id: string, channels: unknown[]) => ({ id, start: { channels } }) as never;
  it("finds the plan by the campaign's id on its own channel, never by another channel's", () => {
    const plans = [p("a", [{ channel: "meta", platformCampaignId: "9" }]), p("b", [{ channel: "google", campaignIds: ["r1", "r2"] }])];
    expect(planOf(plans, "meta", "9")?.id).toBe("a");
    expect(planOf(plans, "google", "r2")?.id).toBe("b");
    expect(planOf(plans, "linkedin", "9")).toBeUndefined();
  });
});
