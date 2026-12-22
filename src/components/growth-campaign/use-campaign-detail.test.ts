import { describe, expect, it, vi } from "vitest";

const get = vi.hoisted(() => vi.fn());
const listAds = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/tiktok-ads", () => ({ tiktokAdsApi: { getCampaign: get, listAds } }));

const { loadTikTok } = await import("./use-campaign-detail");

describe("the TikTok campaign page loader", () => {
  it("★reads the managed campaign into the page's shape, with the lifetime and daily figures and its account", async () => {
    get.mockResolvedValue({ id: "t1", name: "Hampers", status: "PAUSED", objective: "website_traffic", currency: "INR", adAccountId: "700", confirmed: true, budget: { daily: 66.67, total: 1000, spent: 12 }, schedule: { startsAt: "2026-12-10T00:00:00Z", endsAt: "2026-12-24T00:00:00Z" }, stats: { spend: 12 } });
    listAds.mockResolvedValue({ ads: [] });
    expect(await loadTikTok("t1")).toMatchObject({
      channel: "tiktok", id: "t1", account: "700", name: "Hampers", status: "paused", objective: "website traffic", currency: "INR", spent: 12,
      current: { name: "Hampers", dailyBudget: 66.67, lifetimeBudget: 1000, startDate: "2026-12-10", endDate: "2026-12-24" },
    });
    expect(get).toHaveBeenCalledWith("t1");
  });
  it("★lists the campaign's ads with TikTok's own status, an ad with none as unknown, and a failed read as not listed (never no ads)", async () => {
    get.mockResolvedValue({ id: "t1", name: "H", status: "ACTIVE", adAccountId: "700", confirmed: true, budget: {}, schedule: {} });
    listAds.mockResolvedValueOnce({ ads: [{ id: "a1", name: "Ad one", status: "enable" }, { id: "a2", name: "Ad two", status: "disable" }, { id: "a3", name: "Ad three" }] });
    const d = (await loadTikTok("t1"))!;
    expect(d.adsListed).toBe(true);
    expect(d.ads.map((a) => [a.id, a.status, a.statusUnknown ?? false])).toEqual([["a1", "active", false], ["a2", "paused", false], ["a3", "unknown", true]]);
    listAds.mockRejectedValueOnce(new Error("down"));
    const f = (await loadTikTok("t1"))!;
    expect(f.adsListed).toBe(false);
    expect(f.ads).toEqual([]);
  });
  it("★carries TikTok's more flag, and leaves it off when the list is whole", async () => {
    get.mockResolvedValue({ id: "t1", name: "H", status: "ACTIVE", adAccountId: "700", confirmed: true, budget: {}, schedule: {} });
    listAds.mockResolvedValueOnce({ ads: [{ id: "a1", name: "Ad", status: "enable" }], more: true });
    expect((await loadTikTok("t1"))!.adsMore).toBe(true);
    listAds.mockResolvedValueOnce({ ads: [{ id: "a1", name: "Ad", status: "enable" }], more: false });
    expect((await loadTikTok("t1"))!.adsMore).toBeUndefined();
  });
});

describe("★RG-L-03 the LinkedIn campaign page loader reads the bidding the campaign was built with", () => {
  it("returns {mode, amount} from linkedinBuild, and none when Peakhour did not build it", async () => {
    vi.resetModules();
    vi.doMock("@/lib/api/linkedin-ads", () => ({ linkedInAdsApi: { managedCampaigns: async () => ({ campaigns: [
      { _id: "a", name: "Built", status: "active", currency: "INR", linkedinBuild: { bidding: "COST_CAP", bidAmount: 120 } },
      { _id: "b", name: "Outside", status: "active", currency: "INR" },
    ] }) } }));
    const { loadLinkedIn } = await import("./use-campaign-detail");
    expect((await loadLinkedIn("a"))!.current.bidding).toEqual({ mode: "COST_CAP", amount: 120 });
    expect((await loadLinkedIn("b"))!.current).not.toHaveProperty("bidding");
  });
});

describe("★RG-P-09 and RG-P-10 the X campaign page loader", () => {
  const camp = { id: "c9", name: "X camp", status: "ACTIVE", dailyBudgetAmountLocalMicro: 5_000_000, fundingInstrumentId: "fi2" };
  const mk = async (over: Record<string, unknown> = {}) => {
    vi.resetModules();
    const x = {
      listAccounts: vi.fn(async () => ({ accounts: [{ id: "acc1" }, { id: "acc2" }], enabledIds: ["acc1", "acc2"], defaultId: "acc2" })),
      listCampaigns: vi.fn(async (a: string) => (a === "acc2" ? [camp] : [])),
      listFundingInstruments: vi.fn(async () => [{ id: "fi1", currency: "USD", description: "Amex" }, { id: "fi2", currency: "INR", description: "Visa 4242" }]),
      listLineItems: vi.fn(async () => [{ id: "li1" }]),
      listPromotedTweets: vi.fn(async () => [{ id: "pt1", tweetId: "77", status: "ACTIVE", approvalStatus: "ACCEPTED" }]),
      ...over,
    };
    vi.doMock("@/lib/api/x-ads", () => ({ xAdsApi: x, microsToDollars: (n: number) => n / 1_000_000 }));
    const { loadX } = await import("./use-campaign-detail");
    return { x, loadX };
  };
  it("finds a campaign in the default account even when it is not the first, and takes the campaign's own funding currency", async () => {
    const { x, loadX } = await mk();
    const d = await loadX("c9", undefined);
    expect(d?.account).toBe("acc2");
    expect(d?.currency).toBe("INR");
    expect(x.listCampaigns.mock.calls[0]![0]).toBe("acc2");
  });
  it("names the payment method that bills the campaign, in its own currency", async () => {
    const { loadX } = await mk();
    expect((await loadX("c9", undefined))?.funding).toBe("Visa 4242 (INR)");
  });
  it("lists the campaign's ads (its promoted posts) instead of asking nothing", async () => {
    const { loadX } = await mk();
    const d = await loadX("c9", undefined);
    expect(d?.adsListed).toBe(true);
    expect(d?.ads).toEqual([{ id: "pt1", name: "Post 77", status: "active", effectiveStatus: "ACCEPTED" }]);
  });
  it("an ads read that fails is 'not listed', never 'no ads'", async () => {
    const { loadX } = await mk({ listLineItems: vi.fn(async () => { throw new Error("x"); }) });
    const d = await loadX("c9", undefined);
    expect(d?.adsListed).toBe(false);
  });
});

describe("★CAMPDET round 13: LinkedIn spend that was never read is not zero", () => {
  it("no performance, or none with a lastUpdated, is 'spend not read yet'; a synced one keeps its figure (even 0)", async () => {
    vi.resetModules();
    vi.doMock("@/lib/api/linkedin-ads", () => ({ linkedInAdsApi: { managedCampaigns: async () => ({ campaigns: [
      { _id: "never", name: "N", status: "active", currency: "INR", budget: { spent: 0 } },
      { _id: "nostamp", name: "S", status: "active", currency: "INR", budget: { spent: 0 }, performance: { spend: 0 } },
      { _id: "nospend", name: "Z", status: "active", currency: "INR", budget: { spent: 500 }, performance: { lastUpdated: "2026-12-20T00:00:00Z" } },
      { _id: "synced", name: "Y", status: "active", currency: "INR", budget: { spent: 0 }, performance: { spend: 0, lastUpdated: "2026-12-20T00:00:00Z" } },
    ] }) } }));
    const { loadLinkedIn } = await import("./use-campaign-detail");
    for (const id of ["never", "nostamp"]) { const d = await loadLinkedIn(id); expect([id, d!.spendUnread, d!.spent]).toEqual([id, true, undefined]); }
    // Synced, but it reported no spend: not read, and never the budget's own `spent`.
    const nospend = await loadLinkedIn("nospend");
    expect([nospend!.spendUnread, nospend!.spent]).toEqual([true, undefined]);
    const ok = await loadLinkedIn("synced");
    expect([ok!.spendUnread, ok!.spent]).toEqual([undefined, 0]);
  });
});
