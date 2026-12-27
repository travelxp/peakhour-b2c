// @vitest-environment jsdom
import * as React from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 60_000 });

/**
 * CAMPDET: a campaign's own page. The header says when it was paused or since when it runs and what it spent of its budget; the tab strip names the Google tab "Google Ads",
 * counts the ads and the changes, and leaves out the tabs a Google campaign Google never confirmed (or has no ad account for) cannot have; the Changes tab names the ad
 * and the status change of an action, in the business's own zone.
 */
const h = vi.hoisted(() => ({
  tab: "overview",
  listCampaigns: vi.fn(),
  getSettings: vi.fn(),
  getAdGroups: vi.fn(),
  getBidding: vi.fn(),
  changes: vi.fn(),
  zone: "Asia/Kolkata" as string | undefined,
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: () => {} }), usePathname: () => "/x", useSearchParams: () => new URLSearchParams(`tab=${h.tab}`) }));
vi.mock("@/providers/auth-provider", () => {
  const v = { business: { _id: "B1" }, org: { _id: "O1" }, orgs: [{ _id: "O1", role: "owner" }] };
  return { useAuth: () => v, useOptionalAuth: () => v };
});
vi.mock("@/hooks/use-can-spend", () => ({ useCanSpend: () => true }));
vi.mock("@/hooks/use-business-zone", () => ({ useBusinessZone: () => h.zone ?? "Asia/Kolkata", useCampaignZone: () => { const z: string | undefined = h.zone; return { zone: z, status: z ? "ready" : "loading", retry: () => undefined }; } }));
vi.mock("./use-can-pause", async (orig) => ({ ...(await orig<typeof import("./use-can-pause")>()), useCanPause: () => true }));
vi.mock("@/hooks/use-channel-settings-spec", () => ({ useChannelSettingsSpec: () => ({ spec: {}, isPending: false, isError: false, refetch: () => undefined }) }));
vi.mock("./use-plan-drafts", () => ({ useStartedPlans: () => ({ plans: [], ready: true }) }));
vi.mock("@/components/console/tabs-strip", () => ({
  TabsStrip: ({ tabs, activeKey }: { tabs: Array<{ key: string; label: string; count?: number | string }>; activeKey?: string }) => (
    <ul data-slot="tabs" data-active={activeKey}>{tabs.map((t) => <li key={t.key}>{t.label}{t.count !== undefined ? ` ${t.count}` : ""}</li>)}</ul>
  ),
}));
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
    getTargeting: async () => ({}),
    setStatus: vi.fn(),
  },
}));
vi.mock("@/lib/api/campaign-edit", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/campaign-edit")>()),
  campaignEditApi: { writable: async () => ({ channel: "google", settings: ["name"], editable: true }), save: vi.fn(), changes: (...a: unknown[]) => h.changes(...a), undo: vi.fn() },
}));

const { CampaignEditScreen } = await import("./campaign-edit-screen");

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
const tabs = () => [...document.querySelectorAll("[data-slot=tabs] li")].map((l) => l.textContent);
const LIVE = { id: "g9", name: "Search cardamom", status: "paused", adAccountId: "123", platformCampaignId: "777", currency: "INR", budget: { spent: 18500 }, createdAt: "2026-11-20" };
/** What the api's changes call answers: the newest entries and whether older ones exist. */
const list = (entries: unknown[], more = false) => ({ entries, more });
const log = (over: Record<string, unknown>) => ({ id: "c1", source: "person", kind: "action", at: "2026-12-03T20:00:00Z", mine: true, changes: [], relearn: false, partial: false, undone: false, undoable: false, ...over });

beforeAll(() => { HTMLElement.prototype.showPopover ??= function () {}; HTMLElement.prototype.hidePopover ??= function () {}; Element.prototype.getAnimations ??= () => []; });
beforeEach(() => {
  h.tab = "overview"; h.zone = "Asia/Kolkata";
  h.listCampaigns.mockReset().mockResolvedValue({ campaigns: [LIVE] });
  h.getSettings.mockReset().mockResolvedValue({ settings: { name: "Search cardamom", channelType: "SEARCH", startDate: "2026-11-20", budget: { amount: 500, currencyCode: "INR" } } });
  h.getAdGroups.mockReset().mockResolvedValue({ adGroups: [], ads: [{ id: "1~2", adGroupId: "1", headlines: ["Alleppey green cardamom"], status: "ENABLED", finalUrls: [] }, { id: "1~3", adGroupId: "1", headlines: ["Buy cardamom online"], status: "PAUSED", finalUrls: [] }] });
  h.getBidding.mockReset().mockResolvedValue({ bidding: null });
  h.changes.mockReset().mockResolvedValue(list([]));
});
afterEach(() => { act(() => root?.unmount()); document.body.replaceChildren(); root = undefined; });

describe("a campaign's page header and tabs", () => {
  it("★the Google tab is named Google Ads and counts its ads; Changes counts the log; zero is not drawn", async () => {
    h.changes.mockResolvedValue(list([log({ id: "a", changes: [{ setting: "adStatus", label: "Paused an ad", to: "PAUSED" }] }), log({ id: "b", changes: [{ setting: "adStatus", label: "Turned on an ad", to: "ENABLED" }] })]));
    await mount();
    expect(tabs()).toEqual(["Overview", "Settings", "Google Ads 2", "Changes 2"]);
    h.changes.mockResolvedValue(list([]));
    act(() => root?.unmount()); document.body.replaceChildren();
    await mount();
    expect(tabs()).toEqual(["Overview", "Settings", "Google Ads 2", "Changes"]);
  });

  it("★Changes says N+ only when the api says older changes exist, never from a hard-coded count", async () => {
    const many = (n: number, more: boolean) => list(Array.from({ length: n }, (_, i) => log({ id: `m${i}`, changes: [{ setting: "adStatus", label: "Paused an ad", to: "PAUSED" }] })), more);
    h.changes.mockResolvedValue(many(50, false));
    await mount();
    expect(tabs()).toContain("Changes 50");
    act(() => root?.unmount()); document.body.replaceChildren();
    h.changes.mockResolvedValue(many(50, true));
    await mount();
    expect(tabs()).toContain("Changes 50+");
  });

  it("★while the business zone is loading there is no day in the header and the Changes tab keeps loading", async () => {
    h.zone = undefined;
    h.changes.mockResolvedValue(list([log({ changes: [{ setting: "campaignStatus", label: "Paused the campaign", from: "active", to: "paused", subject: { kind: "campaign", id: "g9" } }] })]));
    await mount();
    expect(text()).not.toMatch(/paused \d/);
    act(() => root?.unmount()); document.body.replaceChildren();
    h.tab = "changes";
    await mount();
    // The list keeps loading until the zone is known: no rows, no blank times, no "Can be undone until ."
    expect(text()).not.toContain("You paused the campaign");
    expect(text()).not.toContain("until .");
    expect(text()).not.toMatch(/\b\d{1,2}:\d{2}\b/);
    h.zone = "Asia/Kolkata";
  });
  it("★a Changes list that failed to load leaves the header with the status word alone, never a day", async () => {
    h.changes.mockRejectedValue(new Error("boom"));
    await mount();
    expect(text()).toContain("paused");
    expect(text()).not.toMatch(/paused \d/);
  });

  it("★★a Google campaign paused in Peakhour (and maybe resumed and paused again in Google Ads) says just paused: Google reports no last-change time, so no day is confirmed", async () => {
    h.changes.mockResolvedValue(list([log({ changes: [{ setting: "campaignStatus", label: "Paused the campaign", from: "active", to: "paused", subject: { kind: "campaign", id: "g9" } }] })]));
    await mount();
    expect(text()).toContain("paused");
    expect(text()).not.toMatch(/paused \d/);
    expect(text()).toContain("₹18,500 spent");
  });

  it("★a Google campaign with no ad account on file has no Settings and no Google Ads tab, and an address naming one opens the Overview", async () => {
    h.listCampaigns.mockResolvedValue({ campaigns: [{ ...LIVE, adAccountId: undefined, status: "active" }] });
    h.tab = "settings";
    await mount();
    expect(tabs()).toEqual(["Overview", "Changes"]);
    expect(document.querySelector("[data-slot=tabs]")?.getAttribute("data-active")).toBe("overview");
    expect(text()).toContain("it can only be paused here");
    expect(h.getSettings).not.toHaveBeenCalled();
  });
});

describe("the Changes tab names what an action was", () => {
  it("★an ad pause reads who, which ad, and Running to Paused", async () => {
    h.tab = "changes";
    h.changes.mockResolvedValue(list([log({ changes: [{ setting: "adStatus", label: "Paused an ad", from: "ENABLED", to: "PAUSED", subject: { kind: "ad", id: "1~2" } }] })]));
    await mount();
    expect(text()).toContain("You paused an ad");
    expect(text()).toContain("Ad: Alleppey green cardamom");
    expect(text()).toContain("Status: Running to Paused");
    // the business zone (India) puts 20:00 UTC on 3 Dec on the 4th
    expect(text()).toMatch(/4 Dec|Dec 4/);
  });
  it("an action with no ad name known shows its status only", async () => {
    h.tab = "changes";
    h.changes.mockResolvedValue(list([log({ changes: [{ setting: "adStatus", label: "Paused an ad", to: "PAUSED", subject: { kind: "ad", id: "9~9" } }] })]));
    await mount();
    expect(text()).toContain("Status: Paused");
    expect(text()).not.toContain("Ad:");
  });
  it("an ad the channel listed with no name (the placeholder \"Ad\") is not named in the entry", async () => {
    h.tab = "changes";
    h.getAdGroups.mockResolvedValue({ adGroups: [], ads: [{ id: "1~2", adGroupId: "1", headlines: [], status: "ENABLED", finalUrls: [] }] });
    h.changes.mockResolvedValue(list([log({ changes: [{ setting: "adStatus", label: "Paused an ad", to: "PAUSED", subject: { kind: "ad", id: "1~2" } }] })]));
    await mount();
    expect(text()).toContain("Status: Paused");
    expect(text()).not.toContain("Ad: Ad"); // rows run together in textContent ("Ad: AdStatus: Paused"), so a word boundary would never see it
  });
  it("an empty log says No changes yet; a failed read is an error, not that", async () => {
    h.tab = "changes";
    await mount();
    expect(text()).toContain("No changes yet");
    act(() => root?.unmount()); document.body.replaceChildren();
    h.changes.mockRejectedValue(new Error("boom"));
    await mount();
    expect(text()).not.toContain("No changes yet");
  });
});
