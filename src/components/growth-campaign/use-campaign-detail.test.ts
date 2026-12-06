import { describe, expect, it, vi } from "vitest";

const get = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/tiktok-ads", () => ({ tiktokAdsApi: { getCampaign: get } }));

const { loadTikTok } = await import("./use-campaign-detail");

describe("the TikTok campaign page loader", () => {
  it("★reads the managed campaign into the page's shape, with the lifetime and daily figures and its account", async () => {
    get.mockResolvedValue({ id: "t1", name: "Hampers", status: "PAUSED", objective: "website_traffic", currency: "INR", adAccountId: "700", confirmed: true, budget: { daily: 66.67, total: 1000, spent: 12 }, schedule: { startsAt: "2026-12-10T00:00:00Z", endsAt: "2026-12-24T00:00:00Z" }, stats: { spend: 12 } });
    expect(await loadTikTok("t1")).toMatchObject({
      channel: "tiktok", id: "t1", account: "700", name: "Hampers", status: "paused", objective: "website traffic", currency: "INR", spent: 12,
      current: { name: "Hampers", dailyBudget: 66.67, lifetimeBudget: 1000, startDate: "2026-12-10", endDate: "2026-12-24" },
    });
    expect(get).toHaveBeenCalledWith("t1");
  });
});
