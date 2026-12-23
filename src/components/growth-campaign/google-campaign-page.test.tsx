// @vitest-environment jsdom
import * as React from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 60_000 });

/** RV-B1: a Google campaign's page carries the old panel's live targeting, keyword on/off, keyword ideas, ad groups and bidding history. */
const h = vi.hoisted(() => ({
  tab: "settings",
  canSpend: true as boolean | undefined,
  canPause: true as boolean | undefined,
  searchChannel: "SEARCH" as string,
  statusText: "active" as string,
  getTargeting: vi.fn(),
  setTargeting: vi.fn(),
  setKeywordStatus: vi.fn(),
  getKeywordIdeas: vi.fn(),
  getAdGroups: vi.fn(),
  setAdStatus: vi.fn(),
  getBiddingHistory: vi.fn(),
  save: vi.fn(),
  listCampaigns: vi.fn(),
  removeCampaign: vi.fn(),
  push: vi.fn(),
  changes: [] as unknown[],
  undo: vi.fn(),
}));

vi.mock("@/hooks/use-business-zone", () => ({ useBusinessZone: () => "Asia/Kolkata", useCampaignZone: () => { const z: string | undefined = "Asia/Kolkata"; return { zone: z, status: z ? "ready" : "loading", retry: () => undefined }; } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: (...a: unknown[]) => h.push(...a), replace: () => {} }), usePathname: () => "/x", useSearchParams: () => new URLSearchParams(`tab=${h.tab}`) }));
vi.mock("@/providers/auth-provider", () => {
  const v = { business: { _id: "B1" }, org: { _id: "O1" }, orgs: [{ _id: "O1", role: "owner" }] };
  return { useAuth: () => v, useOptionalAuth: () => v };
});
vi.mock("@/hooks/use-can-spend", () => ({ useCanSpend: () => h.canSpend }));
vi.mock("./use-can-pause", async (orig) => ({ ...(await orig<typeof import("./use-can-pause")>()), useCanPause: () => h.canPause }));
vi.mock("@/hooks/use-channel-settings-spec", () => ({ useChannelSettingsSpec: () => ({ spec: {}, isPending: false, isError: false, refetch: () => undefined }) }));
vi.mock("./use-campaign-detail", () => ({
  useCampaignDetail: () => ({
    kind: "ready", refetch: () => undefined,
    detail: { channel: "google", id: "c1", adAccountId: "123", name: "Linen", status: h.statusText, objective: h.searchChannel, currency: "INR", current: { name: "Linen", dailyBudget: 500, bidding: { strategy: "TARGET_CPA", form: "standard", target: 100 } }, ads: [] },
  }),
}));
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
    getTargeting: (...a: unknown[]) => h.getTargeting(...a),
    setTargeting: (...a: unknown[]) => h.setTargeting(...a),
    setKeywordStatus: (...a: unknown[]) => h.setKeywordStatus(...a),
    getKeywordIdeas: (...a: unknown[]) => h.getKeywordIdeas(...a),
    getAdGroups: (...a: unknown[]) => h.getAdGroups(...a),
    setAdStatus: (...a: unknown[]) => h.setAdStatus(...a),
    getBiddingHistory: (...a: unknown[]) => h.getBiddingHistory(...a),
    listCampaigns: (...a: unknown[]) => h.listCampaigns(...a),
    listLanguages: async () => ({ languages: [{ languageConstant: "languageConstants/1000", name: "English" }] }),
    searchLocations: async () => ({ locations: [] }),
    setStatus: async () => undefined,
    removeCampaign: (...a: unknown[]) => h.removeCampaign(...a),
  },
}));
vi.mock("@/lib/api/campaign-edit", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/campaign-edit")>()),
  campaignEditApi: { writable: async () => ({ channel: "google", settings: ["name"], editable: true }), save: (...a: unknown[]) => h.save(...a), changes: async () => ({ entries: h.changes, more: false }), undo: (...a: unknown[]) => h.undo(...a) },
}));

const { CampaignEditScreen } = await import("./campaign-edit-screen");

let root: Root | undefined;
/** The typed-name box loads as its own chunk (ConfirmAction keeps it out of every other page): wait for it, as long as a slow runner needs. */
const until = async <T,>(get: () => T | null | undefined): Promise<T> => {
  for (let i = 0; i < 200; i++) { const v = get(); if (v) return v; await act(async () => { await new Promise((r) => setTimeout(r, 25)); }); }
  throw new Error("timed out waiting for the element");
};
const flush = async () => { for (let i = 0; i < 8; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
async function mount() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(<QueryClientProvider client={qc}><CampaignEditScreen id="google:c1" /></QueryClientProvider>); });
  await flush();
}
const text = () => document.body.textContent ?? "";
const button = (name: RegExp) => [...document.querySelectorAll("button")].find((b) => name.test(b.getAttribute("aria-label") ?? b.textContent ?? "")) as HTMLButtonElement | undefined;
const input = (label: RegExp) => [...document.querySelectorAll("input")].find((i) => label.test(i.getAttribute("aria-label") ?? "")) as HTMLInputElement | undefined;
async function type(el: HTMLInputElement, v: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

const targeting = {
  managedCampaignId: "c1",
  channelType: "SEARCH",
  targeting: {
    locations: [{ resourceName: "r1", status: "ENABLED", geoTargetConstant: "geoTargetConstants/1", name: "Spain" }],
    radii: [],
    languages: [{ resourceName: "l1", status: "ENABLED", languageConstant: "languageConstants/1000", name: "English" }],
    keywords: [
      { resourceName: "customers/1/adGroupCriteria/11~22", status: "ENABLED", text: "linen shirts", matchType: "PHRASE" },
      { resourceName: "customers/1/adGroupCriteria/11~23", status: "PAUSED", text: "linen dress", matchType: "EXACT" },
    ],
    negativeKeywords: [{ resourceName: "customers/1/adGroupCriteria/11~30", status: "ENABLED", text: "free", matchType: "BROAD" }],
  },
};

beforeAll(() => { HTMLElement.prototype.showPopover ??= function () {}; HTMLElement.prototype.hidePopover ??= function () {}; Element.prototype.getAnimations ??= () => []; });
beforeEach(() => {
  h.tab = "settings"; h.canSpend = true; h.canPause = true; h.searchChannel = "SEARCH"; h.statusText = "active";
  h.getTargeting.mockReset().mockResolvedValue(targeting);
  h.setTargeting.mockReset().mockResolvedValue({ managedCampaignId: "c1", appliedAt: "x" });
  h.setKeywordStatus.mockReset().mockResolvedValue({});
  h.getKeywordIdeas.mockReset().mockResolvedValue({ managedCampaignId: "c1", source: "google_ads_keyword_planner", network: "GOOGLE_SEARCH", seed: "keyword_seed", ideas: [{ text: "linen trousers", avgMonthlySearches: 1200 }], currencyCode: "INR" });
  h.getAdGroups.mockReset().mockResolvedValue({ managedCampaignId: "c1", channelType: "SEARCH", adGroups: [{ id: "11", name: "Shirts group", status: "ENABLED" }], ads: [{ id: "11~5", adGroupId: "11", status: "ENABLED", headlines: ["Linen shirts"], descriptions: [], finalUrls: ["https://x.test"] }, { id: "11~6", adGroupId: "11", status: "PAUSED", headlines: ["Linen dress"], descriptions: [], finalUrls: [] }] });
  h.setAdStatus.mockReset().mockResolvedValue({ managedCampaignId: "c1", adId: "11~5", status: "PAUSED", changed: true });
  h.getBiddingHistory.mockReset().mockResolvedValue({ adAccountId: "123", history: { conversions30d: 4, minimum: 15, days: 30 } });
  h.save.mockReset().mockResolvedValue({ relearn: { will: false, reasons: [] } });
  h.removeCampaign.mockReset().mockResolvedValue({ managedCampaignId: "c1", status: "REMOVED", changed: true, removedAt: "x" });
  h.push.mockReset();
  h.listCampaigns.mockReset().mockResolvedValue({ campaigns: [] });
  h.changes = [];
  h.undo.mockReset().mockResolvedValue({});
});
afterEach(() => { act(() => root?.unmount()); document.body.replaceChildren(); root = undefined; });

describe("Google campaign page: targeting", () => {
  it("★shows the live locations, keywords and paused keywords, and offers no language editor on Search", async () => {
    await mount();
    expect(h.getTargeting).toHaveBeenCalledWith("c1");
    expect(text()).toContain("Spain");
    expect(text()).toContain("linen shirts");
    expect(text()).toContain("Paused keywords");
    expect(text()).toContain("nothing to set here");
    expect(button(/google add a language/i)).toBeUndefined();
  });
  it("★a keyword added is held, counted, and goes out through the batched save as ONE targeting setting (what it was, what it becomes)", async () => {
    await mount();
    await type(input(/google add keyword/i)!, "linen trousers");
    await act(async () => { button(/google add the keyword/i)!.click(); });
    await flush();
    expect(text()).toContain("1 change not saved yet");
    expect(h.save).not.toHaveBeenCalled();
    await act(async () => { button(/^review and save$/i)!.click(); });
    await flush();
    expect(text()).toContain("Add keyword: linen trousers (Phrase)");
    expect(h.save).toHaveBeenCalledTimes(1);
    expect(h.save.mock.calls[0]![2]).toMatchObject({ dryRun: true });
    await act(async () => { button(/^save changes$/i)!.click(); });
    await flush();
    expect(h.save).toHaveBeenCalledTimes(2);
    const input2 = h.save.mock.calls[1]![2];
    expect(input2.dryRun).toBeUndefined();
    expect(input2.changes).toHaveLength(1);
    const c = input2.changes[0];
    expect(c.setting).toBe("targeting");
    expect(c.from.keywords).toEqual([{ text: "linen shirts", matchType: "PHRASE" }]);
    expect(c.to.keywords).toEqual([{ text: "linen shirts", matchType: "PHRASE" }, { text: "linen trousers", matchType: "PHRASE" }]);
    // Languages are carried back unchanged, never dropped by a keyword edit; the route is not called around the log.
    expect(c.to.languages).toEqual(["languageConstants/1000"]);
    expect(h.setTargeting).not.toHaveBeenCalled();
  });
  it("★Google no longer matches what the page showed (STALE_PREVIOUS): the page reads targeting again and drops the held change", async () => {
    const { ApiError } = await import("@/lib/api");
    h.save.mockRejectedValueOnce(new ApiError("STALE_PREVIOUS", "Targeting was changed since this page was opened. Reload the campaign and try again.", 409, undefined, { setting: "targeting" }));
    await mount();
    await type(input(/google add keyword/i)!, "linen trousers");
    await act(async () => { button(/google add the keyword/i)!.click(); });
    await flush();
    expect(text()).toContain("1 change not saved yet");
    const reads = h.getTargeting.mock.calls.length;
    await act(async () => { button(/^review and save$/i)!.click(); });
    await flush();
    expect(h.getTargeting.mock.calls.length).toBeGreaterThan(reads);
    expect(text()).not.toContain("1 change not saved yet");
  });
  it("★another setting that changed (STALE_PREVIOUS on the daily budget) keeps the held targeting edit and does not reload targeting", async () => {
    const { ApiError } = await import("@/lib/api");
    h.save.mockRejectedValueOnce(new ApiError("STALE_PREVIOUS", "Daily budget was changed since this page was opened. Reload the campaign and try again.", 409, undefined, { setting: "dailyBudget" }));
    await mount();
    await type(input(/google add keyword/i)!, "linen trousers");
    await act(async () => { button(/google add the keyword/i)!.click(); });
    await flush();
    const reads = h.getTargeting.mock.calls.length;
    await act(async () => { button(/^review and save$/i)!.click(); });
    await flush();
    expect(h.getTargeting.mock.calls.length).toBe(reads);
    expect(text()).toContain("1 change not saved yet");
  });
  it("★taking out a negative keyword says in the review that an undo brings it back as a new keyword", async () => {
    await mount();
    await act(async () => { button(/google take out negative keyword free/i)!.click(); });
    await flush();
    await act(async () => { button(/^review and save$/i)!.click(); });
    await flush();
    expect(text()).toContain("Take out negative keyword: free (Broad)");
    expect(text()).toContain("brings back keywords you took out as new keywords");
  });
  it("★taking out the last location is refused at Review and save, and nothing is sent", async () => {
    await mount();
    await act(async () => { button(/google remove location spain/i)!.click(); });
    await flush();
    expect(text()).toContain("Add at least one location or radius");
    await act(async () => { button(/^review and save$/i)!.click(); });
    await flush();
    expect(h.save).not.toHaveBeenCalled();
  });
  it("★a keyword's own Remove asks first and holds no targeting change", async () => {
    await mount();
    await act(async () => { button(/google remove keyword linen shirts/i)!.click(); });
    await flush();
    expect(text()).toContain('Remove "linen shirts"?');
    expect(h.setKeywordStatus).not.toHaveBeenCalled();
    expect(text()).not.toContain("not saved yet");
  });
  it("★pausing a keyword is a direct action, and is disabled while a targeting change is held", async () => {
    await mount();
    await act(async () => { button(/google pause keyword linen shirts/i)!.click(); });
    await flush();
    expect(h.setKeywordStatus).toHaveBeenCalledWith("c1", "11~22", "PAUSED");
    await type(input(/google add keyword/i)!, "linen trousers");
    await act(async () => { button(/google add the keyword/i)!.click(); });
    await flush();
    expect(button(/google pause keyword linen shirts/i)!.disabled).toBe(true);
    expect(text()).toContain("Review and save, or discard, before turning a keyword on or off");
  });
  it("turning a paused keyword on needs the owner or an admin", async () => {
    h.canSpend = false;
    await mount();
    expect(button(/google turn on keyword linen dress/i)!.disabled).toBe(true);
  });
  it("★keyword ideas are asked for on a press, and an idea joins the held keywords at its match type", async () => {
    await mount();
    expect(h.getKeywordIdeas).not.toHaveBeenCalled();
    await act(async () => { button(/get ideas from google/i)!.click(); });
    await flush();
    expect(h.getKeywordIdeas).toHaveBeenCalledTimes(1);
    expect(h.getKeywordIdeas.mock.calls[0]![1]).toMatchObject({ keywords: ["linen shirts"], geoTargetConstants: ["geoTargetConstants/1"] });
    expect(h.getKeywordIdeas.mock.calls[0]![1].language).toBeUndefined();
    expect(text()).toContain("linen trousers");
    await act(async () => { button(/google add idea linen trousers as keyword/i)!.click(); });
    await flush();
    expect(text()).toContain("1 change not saved yet");
  });
  it("Performance Max still offers languages", async () => {
    h.searchChannel = "PERFORMANCE_MAX";
    h.getTargeting.mockResolvedValue({ ...targeting, channelType: "PERFORMANCE_MAX" });
    await mount();
    expect(text()).not.toContain("nothing to set here");
    expect(h.getKeywordIdeas).not.toHaveBeenCalled();
    expect(button(/get ideas from google/i)).toBeUndefined();
  });
});

describe("Google campaign page: bidding history and ads", () => {
  it("★says how many conversions Google has seen, with the warning beside a Target CPA", async () => {
    await mount();
    expect(h.getBiddingHistory).toHaveBeenCalledWith("123");
    expect(text()).toContain("4 in the last 30 days");
    expect(text()).toContain("Target bidding works best with at least 15");
  });
  it("★the Ads tab lists the ad group with its status and each ad, and pauses one ad", async () => {
    h.tab = "ads";
    await mount();
    expect(text()).toContain("Shirts group");
    expect(text()).toContain("Linen shirts");
    await act(async () => { button(/google pause ad linen shirts/i)!.click(); });
    await flush();
    expect(h.setAdStatus).toHaveBeenCalledWith("c1", "11~5", "PAUSED");
  });
  it("★★round 16: a pause that crossed the turn-on (409 PAUSED_MEANWHILE) reads the campaign and its Changes again, not only a toast", async () => {
    const { ApiError } = await import("@/lib/api");
    h.tab = "ads";
    h.setAdStatus.mockRejectedValueOnce(new ApiError("PAUSED_MEANWHILE", "Paused by a teammate meanwhile.", 409));
    const seen: string[] = [];
    const spy = vi.spyOn(QueryClient.prototype, "invalidateQueries").mockImplementation(async (f?: { queryKey?: readonly unknown[] }) => { seen.push(String(f?.queryKey?.[0])); });
    try {
      await mount();
      seen.length = 0;
      await act(async () => { button(/google pause ad linen shirts/i)!.click(); });
      await flush();
      expect(seen).toEqual(expect.arrayContaining(["growth-campaign-detail", "growth-campaign-changes"]));
    } finally { spy.mockRestore(); }
  });
  it("turning an ad on needs the owner or an admin; removing asks first", async () => {
    h.tab = "ads"; h.canSpend = false;
    await mount();
    expect(button(/google turn on ad linen dress/i)!.disabled).toBe(true);
    await act(async () => { button(/google remove ad linen shirts/i)!.click(); });
    await flush();
    expect(h.setAdStatus).not.toHaveBeenCalled();
    expect(text()).toContain("Remove this ad?");
  });
  it("Performance Max says it has no ad groups and reads none", async () => {
    h.tab = "ads"; h.searchChannel = "PERFORMANCE_MAX";
    await mount();
    expect(h.getAdGroups).not.toHaveBeenCalled();
    expect(text()).toContain("Performance Max has no ad groups");
  });
});

describe("Google campaign page: Changes and remove", () => {
  const entry = { id: "e1", source: "person", kind: "edit", at: "2026-12-14T10:00:00Z", userId: "u", relearn: false, partial: false, undone: false, undoable: true, undoExpiresAt: "2026-12-15T10:00:00Z",
    changes: [{ setting: "targeting", label: "Targeting",
      from: { locations: ["geoTargetConstants/1"], radii: [], languages: [], keywords: [{ text: "linen shirts", matchType: "PHRASE" }], negativeKeywords: [{ text: "free", matchType: "BROAD" }], labels: { "geoTargetConstants/1": "Spain" } },
      to: { locations: ["geoTargetConstants/1"], radii: [], languages: [], keywords: [{ text: "linen shirts", matchType: "PHRASE" }, { text: "linen dress", matchType: "EXACT" }], negativeKeywords: [], labels: { "geoTargetConstants/1": "Spain" } } }] };
  it("★a targeting edit is listed in Changes in words, with the undo and its keyword wording", async () => {
    h.tab = "changes"; h.changes = [entry];
    await mount();
    expect(text()).toContain("Take out negative keyword: free (Broad)");
    expect(text()).toContain("come back as new keywords");
    await act(async () => { button(/^undo$/i)!.click(); });
    await flush();
    expect(text()).toContain("Targeting: back to how it was before");
    expect(text()).toContain("Keywords this edit added are removed in Google Ads for good, with their history.");
    expect(text()).toContain("Keywords this edit took out come back as new keywords");
    await act(async () => { button(/^undo change$/i)!.click(); });
    await flush();
    expect(h.undo).toHaveBeenCalledWith("google", "c1", "e1");
  });
  it("★a direct action is listed with who and what, and offers no undo", async () => {
    h.tab = "changes";
    h.changes = [{ id: "a1", source: "person", kind: "action", at: "2026-12-14T10:00:00Z", userId: "u", relearn: false, partial: false, undone: false, undoable: false, changes: [{ setting: "keywordStatus", label: 'Paused the keyword "linen" (broad match)', to: "PAUSED" }] }];
    await mount();
    expect(text()).toContain('A teammate paused the keyword "linen" (broad match)');
    expect(button(/^undo$/i)).toBeUndefined();
    expect(text()).not.toContain("Not set to Not set");
  });
  it("★a campaign whose status the channel left empty says Unknown, not nothing", async () => {
    h.statusText = "";
    await mount();
    expect(text()).toContain("Unknown");
  });
  it("★an action whose outcome was never confirmed says so; a confirmed one does not", async () => {
    h.tab = "changes";
    const row = (id: string, extra: Record<string, unknown>) => ({ id, source: "person", kind: "action", at: "2026-12-14T10:00:00Z", userId: "u", relearn: false, partial: false, undone: false, undoable: false, changes: [{ setting: "keywordStatus", label: "Paused a keyword", to: "PAUSED", ...extra }] });
    h.changes = [row("a1", { unconfirmed: true })];
    await mount();
    expect(text()).toContain("Not confirmed");
    act(() => root?.unmount());
    document.body.replaceChildren();
    h.changes = [row("a2", {})];
    await mount();
    expect(text()).not.toContain("Not confirmed");
  });
  it("★the live targeting is read only while Settings is open, and the account comes from the campaign, not a list read", async () => {
    h.tab = "ads";
    await mount();
    expect(h.getTargeting).not.toHaveBeenCalled();
    act(() => root?.unmount());
    document.body.replaceChildren();
    h.tab = "settings";
    await mount();
    expect(h.getTargeting).toHaveBeenCalled();
    expect(h.getBiddingHistory).toHaveBeenCalledWith("123");
    expect(h.listCampaigns).not.toHaveBeenCalled();
  });
  it("★Remove campaign asks for the typed name, says it cannot be undone, and goes back to Campaigns", async () => {
    await mount();
    await act(async () => { button(/google remove campaign/i)!.click(); });
    await flush();
    expect(text()).toContain("can't be undone");
    const go = () => button(/^remove for good$/i)!;
    expect(go().disabled).toBe(true);
    await until(() => input(/type linen to confirm/i));
    await type(input(/type linen to confirm/i)!, "Lin");
    expect(go().disabled).toBe(true);
    await act(async () => { go().click(); });
    await flush();
    expect(h.removeCampaign).not.toHaveBeenCalled();
    const invalidated = vi.spyOn(QueryClient.prototype, "invalidateQueries");
    await type(input(/type linen to confirm/i)!, "Linen");
    await act(async () => { go().click(); });
    await flush();
    expect(h.removeCampaign).toHaveBeenCalledWith("c1", "Linen");
    // ★The removal is a logged change: its Changes list is invalidated by name.
    expect(invalidated.mock.calls.some(([f]) => JSON.stringify((f as { queryKey?: unknown } | undefined)?.queryKey) === JSON.stringify(["growth-campaign-changes"]))).toBe(true);
    invalidated.mockRestore();
    expect(h.removeCampaign.mock.calls[0]![1]).toBe("Linen");
    expect(h.push).toHaveBeenCalledWith("/dashboard/growth/campaigns");
  });
  it("only the owner or an admin can remove a campaign", async () => {
    h.canSpend = false;
    await mount();
    expect(button(/google remove campaign/i)!.disabled).toBe(true);
  });
});
