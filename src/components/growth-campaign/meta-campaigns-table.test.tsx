// @vitest-environment jsdom
import * as React from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/** RV-B4: Growth › Campaigns lists the Instagram and Facebook campaigns live, with the columns the old panel had (budget, spend, reach, clicks, results) and a switch. */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 60_000 });
const h = vi.hoisted(() => ({ canSpend: true as boolean | undefined, canPause: true as boolean | undefined, listAdAccounts: vi.fn(), listCampaigns: vi.fn(), insights: vi.fn(), setStatus: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, replace: () => {} }), usePathname: () => "/x", useSearchParams: () => new URLSearchParams("") }));
vi.mock("next/link", () => ({ default: ({ children, href, ...r }: { children: React.ReactNode; href: string }) => <a href={href} {...r}>{children}</a> }));
vi.mock("sonner", () => ({ toast: { success: () => {}, error: () => {} } }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "B1" } }) }));
vi.mock("@/hooks/use-can-spend", () => ({ useCanSpend: () => h.canSpend }));
vi.mock("./use-can-pause", async (orig) => ({ ...(await orig<typeof import("./use-can-pause")>()), useCanPause: () => h.canPause }));
vi.mock("@/components/console/window-picker", () => ({ WindowPicker: () => null, useWindow: () => ({ from: "2026-11-10", to: "2026-12-07", label: "Last 28 days" }) }));
vi.mock("@/lib/api/meta-ads", () => ({ metaAdsApi: { listAdAccounts: (...a: unknown[]) => h.listAdAccounts(...a), listCampaigns: (...a: unknown[]) => h.listCampaigns(...a), insights: (...a: unknown[]) => h.insights(...a), setStatus: (...a: unknown[]) => h.setStatus(...a) } }));

const { MetaCampaignsTable } = await import("./meta-campaigns-table");
const acct = (id: string, extra: Record<string, unknown> = {}) => ({ id, name: `Account ${id}`, accountId: id.slice(4), currency: "INR", timezone: "Asia/Kolkata", accountStatus: 1, ...extra });
const camp = (id: string, over: Record<string, unknown> = {}) => ({ id, name: `Campaign ${id}`, status: "ACTIVE", objective: "OUTCOME_SALES", dailyBudget: "50000", createdTime: "", updatedTime: "", ...over });

let root: Root | undefined;
const flush = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
async function mount() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(<QueryClientProvider client={qc}><MetaCampaignsTable /></QueryClientProvider>); });
  await flush();
}
const text = () => document.body.textContent ?? "";
const button = (name: RegExp) => [...document.querySelectorAll("button")].find((b) => name.test(b.getAttribute("aria-label") ?? b.textContent ?? "")) as HTMLButtonElement | undefined;

beforeAll(() => { HTMLElement.prototype.showPopover ??= function () {}; HTMLElement.prototype.hidePopover ??= function () {}; Element.prototype.getAnimations ??= () => []; });
beforeEach(() => {
  h.canSpend = true; h.canPause = true;
  h.listAdAccounts.mockReset().mockResolvedValue({ accounts: [acct("act_1")], enabledAccounts: [], enabledIds: ["act_1"], defaultId: "act_1", knownIds: ["act_1"] });
  h.listCampaigns.mockReset().mockResolvedValue({ campaigns: [camp("1"), camp("2", { status: "PAUSED", dailyBudget: undefined }), camp("3", { onRecord: false }), camp("4", { status: "DELETED" })], truncated: false });
  h.insights.mockReset().mockResolvedValue([{ campaignId: "1", spend: 1200, impressions: 9000, reach: 4100, clicks: 210, results: 12, dateStart: "", dateStop: "" }]);
  h.setStatus.mockReset().mockResolvedValue({});
});
afterEach(() => { act(() => root?.unmount()); document.body.replaceChildren(); root = undefined; });

describe("Instagram and Facebook campaigns table", () => {
  it("★lists the live campaigns with budget, spend, reach, clicks and results for the window; a deleted one is left out; absent figures are words, not 0", async () => {
    await mount();
    expect(h.insights).toHaveBeenCalledWith(["1", "2", "3"], "2026-11-10", "2026-12-07");
    const t = text();
    for (const w of ["Campaign", "Status", "Budget", "Ad spend", "Reach", "Clicks", "Results", "Switch"]) expect(t).toContain(w);
    expect(t).toContain("Campaign 1");
    expect(t).not.toContain("Campaign 4");
    expect(t).toContain("₹500.00/day");
    expect(t).toContain("Set on its ad sets");
    expect(t).toContain("₹1,200.00");
    expect(t).toContain("4,100");
    expect(t).toContain("No figures");
    expect([...document.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toContain("/dashboard/growth/campaigns/1?channel=meta&account=act_1");
  });
  it("Pause calls the campaign status route at once; Switch on asks first (it spends)", async () => {
    await mount();
    await act(async () => { button(/^Pause campaign Campaign 1/)!.click(); });
    expect(h.setStatus).toHaveBeenCalledWith("campaign", "1", "PAUSED");
    await act(async () => { button(/^Switch on campaign Campaign 2/)!.click(); });
    expect(h.setStatus).toHaveBeenCalledTimes(1);
    expect(text()).toContain('Start campaign "Campaign 2"?');
    await act(async () => { button(/Yes, start it/)!.click(); });
    expect(h.setStatus).toHaveBeenLastCalledWith("campaign", "2", "ACTIVE");
  });
  it("★a campaign made outside Peakhour has no switch and says so; a viewer cannot pause or switch on", async () => {
    h.canPause = false; h.canSpend = false;
    await mount();
    expect(button(/^Pause campaign Campaign 3/)).toBeUndefined();
    expect(button(/^Switch on campaign Campaign 3/)).toBeUndefined();
    expect(text()).toContain("Made outside Peakhour");
    expect(button(/^Pause campaign Campaign 1/)!.disabled).toBe(true);
    expect(button(/^Switch on campaign Campaign 2/)!.disabled).toBe(true);
  });
  it("★an account the business has not enabled opens pause-only: it can pause, never start", async () => {
    h.listAdAccounts.mockResolvedValue({ accounts: [acct("act_9")], enabledAccounts: [], enabledIds: [], defaultId: null, knownIds: ["act_9"] });
    await mount();
    expect(text()).toContain("pause or lower what is running");
    expect(button(/^Pause campaign Campaign 1/)).toBeTruthy();
    expect(button(/^Switch on campaign/)).toBeUndefined();
  });
  it("a failed read says so with a retry; a business with no ad account shows nothing", async () => {
    h.listAdAccounts.mockRejectedValue(new Error("down"));
    await mount();
    expect(text()).toContain("did not return your ad accounts");
    act(() => root?.unmount()); document.body.replaceChildren();
    h.listAdAccounts.mockReset().mockResolvedValue({ accounts: [], enabledAccounts: [], enabledIds: [], defaultId: null });
    await mount();
    expect(document.querySelector('[data-slot="meta-campaigns"]')).toBeNull();
  });
});
