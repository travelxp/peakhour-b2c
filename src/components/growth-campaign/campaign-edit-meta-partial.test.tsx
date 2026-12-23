// @vitest-environment jsdom
import * as React from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/** RV-B4: a save that fails part-way drops the changes that already landed; on several ad sets a spec-row setting is held and sent per ad set. */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 60_000 });
const h = vi.hoisted(() => ({ detail: undefined as unknown, save: vi.fn(), spec: {} as Record<string, unknown>, tab: "settings", changes: [] as unknown[] }));

vi.mock("@/hooks/use-business-zone", () => ({ useBusinessZone: () => "Asia/Kolkata", useCampaignZone: () => { const z: string | undefined = "Asia/Kolkata"; return { zone: z, status: z ? "ready" : "loading", retry: () => undefined }; } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, replace: () => {} }), usePathname: () => "/x", useSearchParams: () => new URLSearchParams(`tab=${h.tab}`) }));
vi.mock("@/hooks/use-can-spend", () => ({ useCanSpend: () => true }));
vi.mock("./use-can-pause", async (orig) => ({ ...(await orig<typeof import("./use-can-pause")>()), useCanPause: () => true }));
vi.mock("@/hooks/use-channel-settings-spec", () => ({ useChannelSettingsSpec: () => ({ spec: h.spec, isPending: false, isError: false, refetch: () => undefined }) }));
vi.mock("./use-campaign-detail", () => ({ useCampaignDetail: () => ({ kind: "ready", detail: h.detail, refetch: () => undefined }) }));
vi.mock("./use-plan-drafts", () => ({ useStartedPlans: () => ({ plans: [], ready: true }) }));
vi.mock("./meta-ads-tab", () => ({ MetaAdsTab: () => null }));
vi.mock("@/components/console/tabs-strip", () => ({ TabsStrip: () => null }));
vi.mock("@/components/console/window-picker", () => ({ WindowPicker: () => null, useWindow: () => ({ from: "2026-11-10", to: "2026-12-07", label: "Last 28 days" }) }));
vi.mock("@/lib/api/campaign-performance", () => ({ campaignPerformanceApi: { read: async () => null } }));
vi.mock("@/lib/api/meta-ads", () => ({ metaAdsApi: { insights: async () => [], insightsByLevel: async () => [], setStatus: async () => ({}) } }));
vi.mock("@/lib/api/google-ads", () => ({ googleAdsApi: {} }));
vi.mock("@/lib/api/linkedin-ads", () => ({ linkedInAdsApi: {} }));
vi.mock("@/lib/api/x-ads", () => ({ xAdsApi: {} }));
vi.mock("@/lib/api/tiktok-ads", () => ({ tiktokAdsApi: {} }));
vi.mock("sonner", () => ({ toast: { success: () => {}, error: () => {} } }));
vi.mock("@/lib/api/campaign-edit", async (orig) => ({ ...(await orig<typeof import("@/lib/api/campaign-edit")>()), campaignEditApi: { writable: async () => ({ channel: "meta", settings: ["name", "adsetDailyBudget", "bidAmount"], editable: true }), save: (...a: unknown[]) => h.save(...a), changes: async () => ({ entries: h.changes, more: false }), undo: async () => ({}) } }));

const { CampaignEditScreen } = await import("./campaign-edit-screen");
let root: Root | undefined;
const flush = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const set = (id: string, name: string) => ({ id, name, status: "active", dailyBudget: 500, startDate: "2026-12-01", endDate: "2026-12-31", countries: ["GB"], ageMin: 25, ageMax: 54, finerGeo: false, outside: false });
const buttons = () => [...document.querySelectorAll("button")];
const byLabel = (re: RegExp) => buttons().find((b) => re.test(b.getAttribute("aria-label") ?? b.textContent ?? "")) as HTMLButtonElement | undefined;
async function click(re: RegExp) { await act(async () => { byLabel(re)!.click(); }); await flush(); }
/** Waits for something a lazy chunk draws, instead of guessing how many ticks it takes: a fixed number of ticks failed on a slow CI runner. */
async function until<T>(find: () => T | null | undefined, what: string): Promise<T> {
  for (let i = 0; i < 200; i++) {
    const hit = find();
    if (hit) return hit;
    await act(async () => { await new Promise((r) => setTimeout(r, 25)); });
  }
  throw new Error(`timed out waiting for ${what}`);
}
async function typeInto(input: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function type(label: RegExp, value: string) {
  await typeInto([...document.querySelectorAll("input")].find((i) => label.test(i.getAttribute("aria-label") ?? "") || label.test(i.closest("fieldset")?.textContent ?? "")) as HTMLInputElement, value);
}
async function mount() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(<QueryClientProvider client={qc}><CampaignEditScreen id="meta:C1" /></QueryClientProvider>); });
  await flush();
}

beforeAll(() => { HTMLElement.prototype.showPopover ??= function () {}; HTMLElement.prototype.hidePopover ??= function () {}; Element.prototype.getAnimations ??= () => []; });
beforeEach(() => {
  h.detail = { channel: "meta", id: "C1", account: "act_1", name: "Hampers", status: "active", currency: "INR", current: { name: "Hampers" }, ads: [], budgetOnAdSets: true, adSets: [set("1", "First"), set("2", "Second")] };
  h.save.mockReset().mockResolvedValue({ relearn: { will: false, reasons: [] } });
  h.spec = {};
  h.tab = "settings";
  h.changes = [];
});
afterEach(() => { act(() => root?.unmount()); document.body.replaceChildren(); root = undefined; });

describe("a save that fails part-way", () => {
  it("★keeps only what did not land: the ad set saved first is not held (or sent) again", async () => {
    await mount();
    await click(/change daily budget of ad set First/i);
    await type(/daily budget for ad set First/i, "700");
    await click(/change daily budget of ad set Second/i);
    await type(/daily budget for ad set Second/i, "650");
    await click(/^Review and save/i);
    // The first ad set lands; the second is refused.
    h.save.mockReset().mockImplementation(async (_c: string, _id: string, input: { adSetId?: string }) => { if (input.adSetId === "2") throw new Error("refused"); return {}; });
    await click(/^(Save|Yes)/i);
    expect(h.save.mock.calls.map((c) => (c[2] as { adSetId?: string }).adSetId)).toEqual(["1", "2"]);
    // Review and save again: only the ad set that did not land is checked and sent.
    h.save.mockReset().mockResolvedValue({ relearn: { will: false, reasons: [] } });
    await click(/^Review and save/i);
    expect(h.save.mock.calls.map((c) => (c[2] as { adSetId?: string }).adSetId)).toEqual(["2"]);
  });
});

describe("spec-row settings on several ad sets", () => {
  it("★a bid amount is held under each ad set and sent with that ad set's id", async () => {
    h.spec = { meta: { key: "meta", label: "Instagram and Facebook", logos: [], groups: ["Bidding"], rows: [{ key: "bid", group: "Bidding", label: "Bid amount", type: "money", default: null, startText: "Meta chooses", availability: "editable", flags: [], editableLive: true, liveKeys: ["bidAmount"] }] } };
    await mount();
    expect(document.body.textContent).toContain("Set on each ad set");
    const sections = [...document.querySelectorAll("section[data-ad-set-id]")];
    expect(sections.map((x) => x.textContent?.includes("Bid amount"))).toEqual([true, true]);
    const second = sections[1]!;
    await act(async () => { ([...second.querySelectorAll("button")].find((b) => /change bid amount/i.test(b.getAttribute("aria-label") ?? "")) as HTMLButtonElement).click(); });
    await flush();
    await typeInto(await until(() => second.querySelector("input"), "the bid amount field"), "12");
    await click(/^Review and save/i);
    const sent = h.save.mock.calls.map((c) => c[2] as { adSetId?: string; changes: Array<{ setting: string }> });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.adSetId).toBe("2");
    expect(sent[0]!.changes.map((c) => c.setting)).toEqual(["bidAmount"]);
  });
});

describe("the Changes tab", () => {
  it("★names the ad set of an ad set's change, so two ad sets' changes read differently", async () => {
    h.tab = "changes";
    const entry = (id: string, adSetId: string) => ({ id, source: "person", kind: "edit", at: "2026-12-10T10:00:00Z", mine: true, adSetId, changes: [{ setting: "adsetDailyBudget", label: "Daily budget", from: 500, to: 700 }], relearn: false, partial: false, undone: false, undoable: false });
    h.changes = [entry("a", "1"), entry("b", "2")];
    await mount();
    const text = document.body.textContent ?? "";
    expect(text).toContain("changed daily budget on ad set First");
    expect(text).toContain("changed daily budget on ad set Second");
  });
});
