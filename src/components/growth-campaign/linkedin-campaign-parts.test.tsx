// @vitest-environment jsdom
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ accounts: undefined as unknown, campaigns: [] as unknown[], sync: vi.fn(), confirm: vi.fn(), setStatus: vi.fn() }));

vi.mock("@ui-sdk/react/button", () => ({ Button: ({ children, ...p }: React.ComponentProps<"button">) => <button type="button" {...p}>{children}</button> }));
vi.mock("./setting-editors/parts", () => ({ SMALL_BTN_CLS: "btn" }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }));
vi.mock("@/components/audience/save-audience-dialog", () => ({ SaveAudienceDialog: () => null }));
vi.mock("@/components/audience/use-saved-audience-dialog", () => ({ UseSavedAudienceDialog: () => null }));
vi.mock("@/lib/api/linkedin-ads", () => ({
  linkedInAdsApi: {
    managedCampaigns: async () => ({ campaigns: h.campaigns, accounts: h.accounts }),
    syncCampaign: (...a: unknown[]) => h.sync(...a),
    confirmAudience: (...a: unknown[]) => h.confirm(...a),
    setStatus: (...a: unknown[]) => h.setStatus(...a),
  },
}));

const { LinkedInCampaignsNotice, LinkedInCampaignNotice, LinkedInSyncButton, LinkedInOverviewExtras, LinkedInAudienceCard, LinkedInStatusActions } = await import("./linkedin-campaign-parts");

let root: Root | undefined;
let qcRef: QueryClient | undefined;
const flush = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
async function mount(node: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  qcRef = qc;
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(<QueryClientProvider client={qc}>{node}</QueryClientProvider>); });
  await flush();
}
const text = () => document.body.textContent ?? "";
const button = (name: RegExp) => [...document.querySelectorAll("button")].find((b) => name.test(b.getAttribute("aria-label") ?? b.textContent ?? "")) as HTMLButtonElement | undefined;
const row = (over: Record<string, unknown> = {}) => ({ _id: "c1", platform: "linkedin", name: "Hampers", status: "active", currency: "INR", platformCampaignId: "p1", createdAt: "2026-12-01", ...over });

beforeEach(() => { h.accounts = undefined; h.setStatus.mockReset().mockResolvedValue({}); h.campaigns = []; h.sync.mockReset().mockResolvedValue({ performance: {} }); h.confirm.mockReset().mockResolvedValue({ campaignId: "c1", confirmedAt: "x", alreadyConfirmed: false }); });
afterEach(async () => { await act(async () => root?.unmount()); document.body.innerHTML = ""; });

describe("LinkedIn alarms", () => {
  it("the Campaigns page names each campaign past its cap or end date, with a link to its page", async () => {
    h.campaigns = [row({ spendAlarm: { overCap: true, spend: 1200, cap: 1000 } }), row({ _id: "c2", name: "Late", flightEndAlarm: { pastEnd: true, endsAt: "2026-11-01T00:00:00Z", checkedSinceEnd: true, reason: "the platform stop failed: rate limit" } }), row({ _id: "c3", name: "Fine" })];
    await mount(<LinkedInCampaignsNotice />);
    expect(text()).toContain("still running past its budget cap");
    expect(text()).toContain("passed its end date");
    const hrefs = [...document.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(hrefs).toContain("/dashboard/growth/campaigns/c1?channel=linkedin");
    expect(hrefs).toContain("/dashboard/growth/campaigns/c2?channel=linkedin");
    expect(text()).not.toContain("Fine");
  });
  it("shows nothing when no campaign is in alarm", async () => {
    h.campaigns = [row()];
    await mount(<LinkedInCampaignsNotice />);
    expect(document.querySelector("[data-slot=linkedin-alarm]")).toBeNull();
  });
  it("a campaign's own page shows only its own alarm", async () => {
    h.campaigns = [row({ spendAlarm: { overCap: true, spend: 1200, cap: 1000 } }), row({ _id: "c2", name: "Other", spendAlarm: { overCap: true, spend: 5, cap: 1 } })];
    await mount(<LinkedInCampaignNotice id="c1" />);
    expect(text()).toContain("Hampers");
    expect(text()).not.toContain("Other");
    expect(document.querySelectorAll("a").length).toBe(0);
  });
});

describe("LinkedIn parts", () => {
  it("★★round 16: a sync that read NO spend never says it did; one that did says so; a reconnect and a rate limit get their own words (the one hook the page's Refresh also uses)", async () => {
    const { toast } = await import("sonner");
    const { ApiError } = await import("@/lib/api");
    vi.mocked(toast.success).mockClear(); vi.mocked(toast.info).mockClear(); vi.mocked(toast.error).mockClear();
    await mount(<LinkedInSyncButton id="c1" />);
    h.sync.mockResolvedValueOnce({ performance: { spend: 12 } });
    await act(async () => { button(/Refresh figures/)!.click(); });
    await flush();
    // ★Round 17: no stamped lastUpdated is a failed store, said so with a Retry that runs the sync again.
    expect(toast.error).toHaveBeenCalledWith("LinkedIn's figures couldn't be saved.", expect.objectContaining({ action: expect.objectContaining({ label: "Retry" }) }));
    expect(toast.success).not.toHaveBeenCalled();
    const retryCalls = h.sync.mock.calls.length;
    const lastErr = vi.mocked(toast.error).mock.calls.at(-1)![1] as unknown as { action: { onClick: () => void } };
    h.sync.mockResolvedValueOnce({ performance: { spend: 12, lastUpdated: "2026-12-23T10:00:00Z" } });
    await act(async () => { lastErr.action.onClick(); });
    await flush();
    expect(h.sync.mock.calls.length).toBe(retryCalls + 1);
    vi.mocked(toast.success).mockClear();
    h.sync.mockResolvedValueOnce({ performance: { spend: 12, lastUpdated: "2026-12-23T10:00:00Z" } });
    await act(async () => { button(/Refresh figures/)!.click(); });
    await flush();
    expect(toast.success).toHaveBeenCalledWith(expect.stringContaining("refreshed"));
    h.sync.mockRejectedValueOnce(new ApiError("NEEDS_REAUTH", "x", 401));
    await act(async () => { button(/Refresh figures/)!.click(); });
    await flush();
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("reconnect"), expect.objectContaining({ action: expect.objectContaining({ label: "Reconnect" }) }));
    h.sync.mockRejectedValueOnce(new ApiError("RATE_LIMITED", "x", 429));
    await act(async () => { button(/Refresh figures/)!.click(); });
    await flush();
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("rate-limiting"), undefined);
  });
  it("Refresh figures now posts the sync for this campaign", async () => {
    await mount(<LinkedInSyncButton id="c1" />);
    await act(async () => { button(/Refresh figures/)!.click(); });
    await flush();
    expect(h.sync).toHaveBeenCalledWith("c1");
  });
  it("Overview shows qualified leads and the cost of each", async () => {
    h.campaigns = [row({ budget: { spent: 1000 }, performance: { impressions: 1, clicks: 1, conversions: 0, spend: 1000, ctr: 0.1, qualifiedLeads: 4 } })];
    await mount(<LinkedInOverviewExtras id="c1" />);
    expect(text()).toContain("Qualified leads");
    expect(text()).toMatch(/250/);
  });
  it("an auto-selected audience can be marked 'Looks right'", async () => {
    h.campaigns = [row({ targetingProvenance: { basis: [{ attribute: "geo", values: ["India"], evidence: [] }] }, audienceOrigin: { source: "auto_proposed", confirmed: false, verified: true, autoSelectedUnconfirmed: true } })];
    await mount(<LinkedInAudienceCard id="c1" canChange />);
    expect(text()).toContain("Auto-selected from your business");
    expect(text()).toContain("India");
    await act(async () => { button(/Looks right/)!.click(); });
    await flush();
    expect(h.confirm).toHaveBeenCalledWith("c1");
  });
});

describe("LinkedIn status actions", () => {
  const live = (over: Record<string, unknown> = {}) => row({ platformCampaignGroupId: "g1", budget: { daily: 500, total: 3000, spent: 0 }, ...over });
  const click = async (b: HTMLButtonElement | undefined) => { await act(async () => { b!.click(); }); await flush(); };

  it("Archive is off for anyone but an owner or admin, and says why", async () => {
    h.campaigns = [live()];
    await mount(<LinkedInStatusActions id="c1" name="Hampers" canSpend={false} />);
    expect(button(/^Archive$/)!.disabled).toBe(true);
    expect(text()).toContain("needs the owner or an admin");
  });
  it("shows no reason while the role is still loading, but keeps the buttons off", async () => {
    h.campaigns = [live({ status: "draft" })];
    await mount(<LinkedInStatusActions id="c1" name="Hampers" canSpend={undefined} />);
    expect(text()).not.toContain("needs the owner or an admin");
    expect(button(/^Archive$/)!.disabled).toBe(true);
    expect(button(/^Start$/)!.disabled).toBe(true);
  });
  it("Archive asks first, in words that do not claim it is for good, then calls the api", async () => {
    h.campaigns = [live()];
    await mount(<LinkedInStatusActions id="c1" name="Hampers" canSpend />);
    await click(button(/^Archive$/));
    expect(h.setStatus).not.toHaveBeenCalled();
    expect(text()).toContain("cannot be restarted from Peakhour");
    expect(text()).not.toMatch(/for good|permanent/i);
    await click(button(/Archive campaign/));
    expect(h.setStatus).toHaveBeenCalledWith("c1", "archived");
  });
  it("★a status change refreshes the campaign's Changes list too", async () => {
    h.campaigns = [live({ status: "draft" })];
    await mount(<LinkedInStatusActions id="c1" name="Hampers" canSpend />);
    const spy = vi.spyOn(qcRef!, "invalidateQueries");
    await click(button(/^Start$/));
    await click(button(/Start and spend/));
    expect(spy.mock.calls.map((c) => (c[0] as { queryKey: unknown[] }).queryKey[0])).toContain("growth-campaign-changes");
  });
  it("Start shows the budget and warns when no audience is set, and only calls after the confirm", async () => {
    h.campaigns = [live({ status: "draft" })];
    await mount(<LinkedInStatusActions id="c1" name="Hampers" canSpend />);
    await click(button(/^Start$/));
    expect(text()).toMatch(/500/);
    expect(text()).toMatch(/3,000/);
    expect(text()).toContain("No audience is set yet");
    expect(h.setStatus).not.toHaveBeenCalled();
    await click(button(/Start and spend/));
    expect(h.setStatus).toHaveBeenCalledWith("c1", "active");
  });
  it("Start is off, with its reason, for an account the business does not use and for a missing campaign group", async () => {
    h.accounts = [{ id: "111", name: "Mine", currency: "INR" }];
    h.campaigns = [live({ status: "paused", adAccountId: "999" })];
    await mount(<LinkedInStatusActions id="c1" name="Hampers" canSpend />);
    expect(button(/^Resume$/)!.disabled).toBe(true);
    expect(text()).toContain("does not use");
    await act(async () => root?.unmount());
    document.body.innerHTML = "";
    h.campaigns = [live({ status: "draft", adAccountId: "999" })];
    await mount(<LinkedInStatusActions id="c1" name="Hampers" canSpend />);
    expect(button(/^Pause$/)).toBeDefined();
    await act(async () => root?.unmount());
    document.body.innerHTML = "";
    h.accounts = undefined;
    h.campaigns = [live({ status: "paused", platformCampaignGroupId: undefined })];
    await mount(<LinkedInStatusActions id="c1" name="Hampers" canSpend />);
    expect(button(/^Resume$/)!.disabled).toBe(true);
    expect(text()).toContain("no LinkedIn campaign group");
  });
  it("offers nothing for an archived campaign", async () => {
    h.campaigns = [live({ status: "archived" })];
    await mount(<LinkedInStatusActions id="c1" name="Hampers" canSpend />);
    expect(document.querySelectorAll("button").length).toBe(0);
  });
});
