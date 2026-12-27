import { beforeEach, describe, expect, it, vi } from "vitest";

/** RV-B4: an Instagram and Facebook campaign is read with ALL its ad sets (each with its own budget, schedule and audience), not just the first. */
const h = vi.hoisted(() => ({ listAdAccounts: vi.fn(), listCampaigns: vi.fn(), listAdSets: vi.fn(), listAds: vi.fn() }));
vi.mock("@/lib/api/meta-ads", () => ({ metaAdsApi: { listAdAccounts: (...a: unknown[]) => h.listAdAccounts(...a), listCampaigns: (...a: unknown[]) => h.listCampaigns(...a), listAdSets: (...a: unknown[]) => h.listAdSets(...a), listAds: (...a: unknown[]) => h.listAds(...a) } }));
vi.mock("@/lib/api/google-ads", () => ({ googleAdsApi: {} }));
vi.mock("@/lib/api/linkedin-ads", () => ({ linkedInAdsApi: {} }));
vi.mock("@/lib/api/x-ads", () => ({ xAdsApi: {}, microsToDollars: (n: number) => n / 1_000_000 }));
vi.mock("@/lib/api/tiktok-ads", () => ({ tiktokAdsApi: {} }));

const { loadMeta } = await import("./use-campaign-detail");

const set = (id: string, over: Record<string, unknown> = {}) => ({ id, name: `Set ${id}`, campaignId: "C1", status: "ACTIVE", billingEvent: "IMPRESSIONS", optimizationGoal: "REACH", dailyBudget: "50000", startTime: "2026-12-01T00:00:00+0530", endTime: "2026-12-31T23:59:00+0530", targeting: { geo_locations: { countries: ["GB"] }, age_min: 25, age_max: 54 }, ...over });

beforeEach(() => {
  h.listAdAccounts.mockReset().mockResolvedValue({ accounts: [{ id: "act_1", name: "A", accountId: "1", currency: "INR", timezone: "Asia/Kolkata", accountStatus: 1 }], enabledAccounts: [], enabledIds: ["act_1"], defaultId: "act_1" });
  h.listCampaigns.mockReset().mockResolvedValue({ campaigns: [{ id: "C1", name: "Hampers", status: "ACTIVE", objective: "OUTCOME_SALES", createdTime: "", updatedTime: "" }], truncated: false });
  h.listAds.mockReset().mockImplementation(async (_a: string, adSetId: string) => ({ ads: [{ id: `ad-${adSetId}`, name: `Ad of ${adSetId}`, adsetId: adSetId, status: "ACTIVE", creativeId: "x", createdTime: "" }], truncated: false }));
});

describe("loadMeta", () => {
  it("★the end date is the campaign's own stop time, else the LATEST ad set end - and none when any ad set runs on; an empty start falls through", async () => {
    h.listAdSets.mockResolvedValue({ adSets: [set("1", { endTime: "2026-12-20T00:00:00+0530" }), set("2", { endTime: "2026-12-31T00:00:00+0530" })], truncated: false });
    expect((await loadMeta("C1", undefined))!.current.endDate).toBe("2026-12-31");
    h.listAdSets.mockResolvedValue({ adSets: [set("1", { endTime: "2026-12-20T00:00:00+0530" }), set("2", { endTime: undefined })], truncated: false });
    expect((await loadMeta("C1", undefined))!.current.endDate).toBeNull();
    h.listCampaigns.mockResolvedValue({ campaigns: [{ id: "C1", name: "Hampers", status: "ACTIVE", objective: "OUTCOME_SALES", createdTime: "", updatedTime: "", startTime: "", stopTime: "2026-12-25T00:00:00+0530" }], truncated: false });
    const d = await loadMeta("C1", undefined);
    expect(d!.current.endDate).toBe("2026-12-25");
    expect(d!.current.startDate).toBe("2026-12-01");
  });
  it("★'running since' is the campaign's own start, else the EARLIEST ad set's, never the first ad set's", async () => {
    h.listAdSets.mockResolvedValue({ adSets: [set("1", { startTime: "2026-12-10T00:00:00+0530" }), set("2", { startTime: "2026-12-03T00:00:00+0530" })], truncated: false });
    expect((await loadMeta("C1", undefined))!.current.startDate).toBe("2026-12-03");
    h.listCampaigns.mockResolvedValue({ campaigns: [{ id: "C1", name: "Hampers", status: "ACTIVE", objective: "OUTCOME_SALES", createdTime: "", updatedTime: "", startTime: "2026-12-01T00:00:00+0530" }], truncated: false });
    expect((await loadMeta("C1", undefined))!.current.startDate).toBe("2026-12-01");
  });
  it("★reads every ad set with its own budget, schedule and audience, and no ads yet (they are read when an ad set is opened)", async () => {
    h.listAdSets.mockResolvedValue({ adSets: [set("1"), set("2", { dailyBudget: undefined, lifetimeBudget: "900000", status: "PAUSED", targeting: { geo_locations: { cities: [{ key: "1" }] }, age_min: 18 } })], truncated: false });
    const d = await loadMeta("C1", undefined);
    expect(d!.adSets).toHaveLength(2);
    expect(d!.adSets![0]).toMatchObject({ id: "1", status: "active", dailyBudget: 500, startDate: "2026-12-01", endDate: "2026-12-31", countries: ["GB"], ageMin: 25, ageMax: 54, finerGeo: false, outside: false });
    expect(d!.adSets![1]).toMatchObject({ id: "2", status: "paused", lifetimeBudget: 9000, dailyBudget: undefined, finerGeo: true, ageMin: 18 });
    expect(d!.ads).toEqual([]);
    expect(d!.timezone).toBe("Asia/Kolkata");
    expect(d!.budgetOnAdSets).toBe(true);
  });
  it("a campaign with its own budget is not 'budget on ad sets'; an ad set made outside Peakhour is marked", async () => {
    h.listCampaigns.mockResolvedValue({ campaigns: [{ id: "C1", name: "Hampers", status: "ACTIVE", objective: "x", dailyBudget: "100000", createdTime: "", updatedTime: "" }], truncated: false });
    h.listAdSets.mockResolvedValue({ adSets: [set("1", { dailyBudget: undefined, onRecord: false })], truncated: true });
    const d = await loadMeta("C1", undefined);
    expect(d!.budgetOnAdSets).toBeUndefined();
    expect(d!.adSets![0]!.outside).toBe(true);
    expect(d!.adSetsMore).toBe(true);
  });
  it("★no ads are read on landing, however many ad sets there are; a campaign's budget on its ad sets leaves the campaign's own figure unset", async () => {
    h.listAdSets.mockResolvedValue({ adSets: Array.from({ length: 10 }, (_, i) => set(String(i + 1))), truncated: false });
    const d = await loadMeta("C1", undefined);
    expect(h.listAds).not.toHaveBeenCalled();
    expect(d!.adSets).toHaveLength(10);
    expect(d!.budgetOnAdSets).toBe(true);
    expect(d!.current.dailyBudget).toBeUndefined();
    expect(d!.current.lifetimeBudget).toBeUndefined();
  });
  it("★Meta's own last-change time rides on the detail (the header shows a logged day only when no later change is possible); none reported leaves it out", async () => {
    h.listAdSets.mockResolvedValue({ adSets: [set("1")], truncated: false });
    h.listCampaigns.mockResolvedValue({ campaigns: [{ id: "C1", name: "Hampers", status: "ACTIVE", objective: "x", createdTime: "", updatedTime: "2026-12-10T08:00:00+0000" }], truncated: false });
    // Meta sends the offset without a colon, which Safari cannot parse: it rides on the detail as a full ISO time.
    expect((await loadMeta("C1", undefined))!.modifiedAt).toBe("2026-12-10T08:00:00.000Z");
    h.listCampaigns.mockResolvedValue({ campaigns: [{ id: "C1", name: "Hampers", status: "ACTIVE", objective: "x", createdTime: "", updatedTime: "" }], truncated: false });
    expect((await loadMeta("C1", undefined))!).not.toHaveProperty("modifiedAt");
  });
});

describe("★CAMPDET round 13: a truncated ad set list is not all the ad sets", () => {
  it("the earliest start and latest end of SOME ad sets are never the campaign's; only its own start and stop are used", async () => {
    h.listAdSets.mockResolvedValue({ adSets: [set("1", { startTime: "2026-12-10T00:00:00+0530", endTime: "2026-12-20T00:00:00+0530" })], truncated: true });
    const d = await loadMeta("C1", undefined);
    expect(d!.current.startDate).toBeUndefined();
    expect(d!.current.endDate).toBeNull();
    h.listAdSets.mockResolvedValue({ adSets: [set("1", { startTime: "2026-12-10T00:00:00+0530", endTime: "2026-12-20T00:00:00+0530" })], truncated: false });
    const whole = await loadMeta("C1", undefined);
    expect(whole!.current.startDate).toBe("2026-12-10");
    expect(whole!.current.endDate).toBe("2026-12-20");
    h.listAdSets.mockResolvedValue({ adSets: [set("1")], truncated: true });
    h.listCampaigns.mockResolvedValue({ campaigns: [{ id: "C1", name: "Hampers", status: "ACTIVE", objective: "x", createdTime: "", updatedTime: "", startTime: "2026-12-01T00:00:00+0530", stopTime: "2026-12-25T00:00:00+0530" }], truncated: false });
    const own = await loadMeta("C1", undefined);
    expect([own!.current.startDate, own!.current.endDate]).toEqual(["2026-12-01", "2026-12-25"]);
  });
});
