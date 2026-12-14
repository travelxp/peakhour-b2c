// @vitest-environment jsdom
import * as React from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/** RV-B4: the ad sets of a running Instagram and Facebook campaign: status, budget, schedule, figures, Pause or Switch on, and Edit through Review and save. */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 60_000 });

const h = vi.hoisted(() => ({
  canPause: true as boolean | undefined,
  setStatus: vi.fn(),
  insightsByLevel: vi.fn(),
  listAds: vi.fn(),
  save: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, replace: () => {} }), usePathname: () => "/x", useSearchParams: () => new URLSearchParams("") }));
vi.mock("./use-can-pause", async (orig) => ({ ...(await orig<typeof import("./use-can-pause")>()), useCanPause: () => h.canPause }));
vi.mock("sonner", () => ({ toast: { success: () => {}, error: () => {} } }));
vi.mock("@/components/console/window-picker", () => ({ WindowPicker: () => null, useWindow: () => ({ from: "2026-11-10", to: "2026-12-07", label: "Last 28 days" }) }));
vi.mock("@/lib/api/meta-ads", () => ({ metaAdsApi: { insightsByLevel: (...a: unknown[]) => h.insightsByLevel(...a), setStatus: (...a: unknown[]) => h.setStatus(...a), listAds: (...a: unknown[]) => h.listAds(...a) } }));
vi.mock("@/lib/api/campaign-edit", async (orig) => ({ ...(await orig<typeof import("@/lib/api/campaign-edit")>()), campaignEditApi: { save: (...a: unknown[]) => h.save(...a) } }));

const { MetaAdSets, adSetBody, adSetCurrent, adSetEditProblem } = await import("./meta-ad-sets");

const adSet = (over: Record<string, unknown> = {}) => ({ id: "111", name: "Hampers UK", status: "active", dailyBudget: 500, startDate: "2026-12-01", endDate: "2026-12-31", countries: ["GB"], ageMin: 25, ageMax: 54, finerGeo: false, outside: false, ads: [{ id: "a1", name: "Hamper ad", status: "active", effectiveStatus: "ACTIVE" }], ...over });
const detail = (sets: unknown[], over: Record<string, unknown> = {}) => ({ channel: "meta", id: "C1", account: "act_1", currency: "INR", timezone: "Asia/Kolkata", name: "c", status: "active", current: {}, ads: [], adSets: sets, ...over }) as never;

let root: Root | undefined;
const flush = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
async function mount(d: unknown, canSpend: boolean | undefined = true) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(<QueryClientProvider client={qc}><MetaAdSets detail={d as never} canSpend={canSpend} onChanged={() => {}} onAddAd={() => {}} /></QueryClientProvider>); });
  await flush();
}
const text = () => document.body.textContent ?? "";
const button = (name: RegExp) => [...document.querySelectorAll("button")].find((b) => name.test(b.getAttribute("aria-label") ?? b.textContent ?? "")) as HTMLButtonElement | undefined;

beforeAll(() => { HTMLElement.prototype.showPopover ??= function () {}; HTMLElement.prototype.hidePopover ??= function () {}; Element.prototype.getAnimations ??= () => []; });
beforeEach(() => {
  h.canPause = true;
  h.setStatus.mockReset().mockResolvedValue({});
  h.save.mockReset().mockResolvedValue({ applied: [], relearn: { will: false, reasons: [] }, dryRun: true });
  h.listAds.mockReset().mockResolvedValue({ ads: [{ id: "b1", name: "Second ad", status: "PAUSED", effectiveStatus: "PAUSED" }] });
  h.insightsByLevel.mockReset().mockImplementation(async (_c: string, level: string) => (level === "adset" ? [{ campaignId: "C1", adsetId: "111", spend: 1200, impressions: 9000, reach: 4100, clicks: 210, results: 12, dateStart: "", dateStop: "" }] : [{ campaignId: "C1", adsetId: "111", adId: "a1", spend: 700, impressions: 5000, reach: 2000, clicks: 100, dateStart: "", dateStop: "" }]));
});
afterEach(() => { act(() => root?.unmount()); document.body.replaceChildren(); root = undefined; });

describe("ad sets", () => {
  it("★lists each ad set with status, budget, schedule, audience and the window's figures (no result is shown as No figures, never 0)", async () => {
    await mount(detail([adSet(), adSet({ id: "222", name: "Hampers IN", status: "paused", dailyBudget: undefined, lifetimeBudget: 9000, endDate: null, countries: ["IN"], ads: undefined })]));
    expect(h.insightsByLevel).toHaveBeenCalledWith("C1", "adset", "2026-11-10", "2026-12-07");
    const t = text();
    expect(t).toContain("Hampers UK");
    expect(t).toMatch(/₹500\.00 a day/);
    expect(t).toContain("Starts 2026-12-01 · ends 2026-12-31");
    expect(t).toContain("United Kingdom · ages 25 to 54");
    expect(t).toContain("Spend ₹1,200.00 · Impressions 9,000 · Reach 4,100 · Clicks 210 · Results 12");
    expect(t).toMatch(/₹9,000\.00 in all/);
    expect(t).toContain("runs until stopped");
    expect(t).toContain("Spend No figures");
    expect(t).not.toMatch(/Results 0\b/);
  });
  it("Pause an ad set calls the ad set's status route; switching on asks first", async () => {
    await mount(detail([adSet(), adSet({ id: "222", name: "Hampers IN", status: "paused", ads: undefined })]));
    await act(async () => { button(/^Pause ad set Hampers UK/)!.click(); });
    expect(h.setStatus).toHaveBeenCalledWith("adSet", "111", "PAUSED");
    await act(async () => { button(/^Switch on ad set Hampers IN/)!.click(); });
    expect(h.setStatus).toHaveBeenCalledTimes(1);
    expect(document.body.textContent).toContain("Switch on Hampers IN?");
    await act(async () => { button(/^Switch on$/)!.click(); });
    expect(h.setStatus).toHaveBeenLastCalledWith("adSet", "222", "ACTIVE");
  });
  it("★a viewer cannot pause or switch on; an ad set made outside Peakhour has no controls and says where to change it", async () => {
    h.canPause = false;
    await mount(detail([adSet(), adSet({ id: "333", name: "Made in Ads Manager", outside: true })]), false);
    expect(button(/^Pause ad set Hampers UK/)!.disabled).toBe(true);
    expect(button(/^Pause ad set Made in Ads Manager/)).toBeUndefined();
    expect(button(/^Edit ad set Made in Ads Manager/)).toBeUndefined();
    expect(text()).toContain("Made outside Peakhour. Change it in Meta Ads Manager.");
    expect(text()).toContain("Viewers can't pause");
  });
  it("an ad set's ads show with their own figures; an ad set whose ads were not read yet reads them when opened", async () => {
    await mount(detail([adSet(), adSet({ id: "222", name: "Hampers IN", ads: undefined })]));
    expect(text()).toContain("Hamper ad");
    expect(text()).toContain("Spend ₹700.00 · Impressions 5,000 · Reach 2,000 · Clicks 100 · Results —");
    expect(h.listAds).not.toHaveBeenCalled();
    await act(async () => { button(/^Show ads of ad set Hampers IN/)!.click(); });
    await flush();
    expect(h.listAds).toHaveBeenCalledWith("act_1", "222");
    expect(text()).toContain("Second ad");
  });
  it("a failed figures read says so and the ad sets stay", async () => {
    h.insightsByLevel.mockRejectedValue(new Error("down"));
    await mount(detail([adSet()]));
    expect(text()).toContain("did not return figures just now");
    expect(text()).toContain("Hampers UK");
    expect(text()).toContain("Spend Unavailable");
  });
});

describe("editing an ad set through Review and save", () => {
  it("★Edit opens its budget, dates, countries and ages; a viewer's Review and save is off with the reason", async () => {
    await mount(detail([adSet()]), false);
    await act(async () => { button(/^Edit ad set Hampers UK/)!.click(); });
    for (const w of ["Daily budget", "Starts", "Ends", "Countries", "Youngest age", "Oldest age"]) expect(text()).toContain(w);
    expect(button(/^Review and save changes to ad set Hampers UK/)!.disabled).toBe(true);
    expect(text()).toContain("needs the owner or an admin");
  });
  it("★a changed budget is checked first (dry run), then saved as the ad set's own budget with the ad set's id and the currency", async () => {
    h.save.mockImplementation(async (_c: string, _id: string, input: { dryRun?: boolean }) => ({ applied: input.dryRun ? [] : ["adsetDailyBudget"], relearn: { will: true, reasons: ["Raising the budget by more than 20% can restart Meta's learning for about a week."] }, dryRun: !!input.dryRun }));
    await mount(detail([adSet()]));
    await act(async () => { button(/^Edit ad set Hampers UK/)!.click(); });
    const input = [...document.querySelectorAll("input")].find((i) => /daily budget/i.test(i.closest("label")?.textContent ?? "") || /daily budget/i.test(document.querySelector(`label[for="${i.id}"]`)?.textContent ?? "")) as HTMLInputElement;
    expect(input).toBeTruthy();
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "800");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      input.blur();
    });
    await flush();
    await act(async () => { button(/^Review and save changes to ad set Hampers UK/)!.click(); });
    await flush();
    expect(h.save).toHaveBeenCalledWith("meta", "C1", { changes: [{ setting: "adsetDailyBudget", from: 500, to: 800 }], adSetId: "111", currency: "INR", dryRun: true });
    expect(text()).toContain("restart Meta's learning");
    await act(async () => { button(/^Save changes$/)!.click(); });
    await flush();
    expect(h.save).toHaveBeenLastCalledWith("meta", "C1", { changes: [{ setting: "adsetDailyBudget", from: 500, to: 800 }], adSetId: "111", currency: "INR" });
  });
  it("an ad set aimed at cities or regions hides countries and says so", async () => {
    await mount(detail([adSet({ finerGeo: true, countries: undefined })]));
    await act(async () => { button(/^Edit ad set Hampers UK/)!.click(); });
    expect(text()).not.toContain("Countries (two letters");
    expect(text()).toContain("specific cities or regions");
  });
  it("★the save body names the ad set's own budget keys and the ad set, never the campaign's", () => {
    const cur = adSetCurrent(adSet() as never);
    expect(adSetBody({ dailyBudget: 800, ageMin: 30 }, cur)).toEqual([{ setting: "adsetDailyBudget", from: 500, to: 800 }, { setting: "ageMin", from: 25, to: 30 }]);
    expect(adSetBody({ dailyBudget: 500 }, cur)).toEqual([]);
    const life = adSetCurrent(adSet({ dailyBudget: undefined, lifetimeBudget: 9000 }) as never);
    expect(adSetBody({ lifetimeBudget: 10000 }, life)).toEqual([{ setting: "adsetLifetimeBudget", from: 9000, to: 10000 }]);
  });
  it("edits that cannot be sent are named before the review", () => {
    const cur = adSetCurrent(adSet() as never);
    expect(adSetEditProblem({ ageMin: 60 }, cur)).toMatch(/youngest age/);
    expect(adSetEditProblem({ endDate: "2026-11-01" }, cur)).toMatch(/end date/);
    expect(adSetEditProblem({ countries: [] }, cur)).toMatch(/at least one country/);
    expect(adSetEditProblem({ countries: ["gb1"] }, cur)).toMatch(/two letters/);
    expect(adSetEditProblem({ ageMin: 30 }, cur)).toBeNull();
  });
});
