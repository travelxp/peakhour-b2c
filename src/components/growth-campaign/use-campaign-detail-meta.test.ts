import { beforeEach, describe, expect, it, vi } from "vitest";

/** RV-B4: an Instagram and Facebook campaign is read with ALL its ad sets (each with its own budget, schedule and audience), not just the first. */
const h = vi.hoisted(() => ({ listAdAccounts: vi.fn(), listCampaigns: vi.fn(), listAdSets: vi.fn(), listAds: vi.fn() }));
vi.mock("@/lib/api/meta-ads", () => ({ metaAdsApi: { listAdAccounts: (...a: unknown[]) => h.listAdAccounts(...a), listCampaigns: (...a: unknown[]) => h.listCampaigns(...a), listAdSets: (...a: unknown[]) => h.listAdSets(...a), listAds: (...a: unknown[]) => h.listAds(...a) } }));
vi.mock("@/lib/api/google-ads", () => ({ googleAdsApi: {} }));
vi.mock("@/lib/api/linkedin-ads", () => ({ linkedInAdsApi: {} }));
vi.mock("@/lib/api/x-ads", () => ({ xAdsApi: {}, microsToDollars: (n: number) => n / 1_000_000 }));
vi.mock("@/lib/api/tiktok-ads", () => ({ tiktokAdsApi: {} }));

const { loadMeta, META_AD_SETS_READ } = await import("./use-campaign-detail");

const set = (id: string, over: Record<string, unknown> = {}) => ({ id, name: `Set ${id}`, campaignId: "C1", status: "ACTIVE", billingEvent: "IMPRESSIONS", optimizationGoal: "REACH", dailyBudget: "50000", startTime: "2026-12-01T00:00:00+0530", endTime: "2026-12-31T23:59:00+0530", targeting: { geo_locations: { countries: ["GB"] }, age_min: 25, age_max: 54 }, ...over });

beforeEach(() => {
  h.listAdAccounts.mockReset().mockResolvedValue({ accounts: [{ id: "act_1", name: "A", accountId: "1", currency: "INR", timezone: "Asia/Kolkata", accountStatus: 1 }], enabledAccounts: [], enabledIds: ["act_1"], defaultId: "act_1" });
  h.listCampaigns.mockReset().mockResolvedValue({ campaigns: [{ id: "C1", name: "Hampers", status: "ACTIVE", objective: "OUTCOME_SALES", createdTime: "", updatedTime: "" }], truncated: false });
  h.listAds.mockReset().mockImplementation(async (_a: string, adSetId: string) => ({ ads: [{ id: `ad-${adSetId}`, name: `Ad of ${adSetId}`, adsetId: adSetId, status: "ACTIVE", creativeId: "x", createdTime: "" }], truncated: false }));
});

describe("loadMeta", () => {
  it("★reads every ad set with its own budget, schedule and audience, and every ad under its ad set", async () => {
    h.listAdSets.mockResolvedValue({ adSets: [set("1"), set("2", { dailyBudget: undefined, lifetimeBudget: "900000", status: "PAUSED", targeting: { geo_locations: { cities: [{ key: "1" }] }, age_min: 18 } })], truncated: false });
    const d = await loadMeta("C1", undefined);
    expect(d!.adSets).toHaveLength(2);
    expect(d!.adSets![0]).toMatchObject({ id: "1", status: "active", dailyBudget: 500, startDate: "2026-12-01", endDate: "2026-12-31", countries: ["GB"], ageMin: 25, ageMax: 54, finerGeo: false, outside: false });
    expect(d!.adSets![1]).toMatchObject({ id: "2", status: "paused", lifetimeBudget: 9000, dailyBudget: undefined, finerGeo: true, ageMin: 18 });
    expect(d!.adSets![0]!.ads!.map((a) => a.id)).toEqual(["ad-1"]);
    expect(d!.ads.map((a) => a.id)).toEqual(["ad-1", "ad-2"]);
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
  it("only the first ad sets have their ads read now; a failed ads read leaves that ad set's ads for its row to read, never 'no ads'", async () => {
    h.listAdSets.mockResolvedValue({ adSets: Array.from({ length: META_AD_SETS_READ + 2 }, (_, i) => set(String(i + 1))), truncated: false });
    h.listAds.mockImplementation(async (_a: string, id: string) => { if (id === "2") throw new Error("down"); return { ads: [], truncated: false }; });
    const d = await loadMeta("C1", undefined);
    expect(h.listAds).toHaveBeenCalledTimes(META_AD_SETS_READ);
    expect(d!.adSets![1]!.ads).toBeUndefined();
    expect(d!.adSets![0]!.ads).toEqual([]);
    expect(d!.adSets![META_AD_SETS_READ]!.ads).toBeUndefined();
  });
});
