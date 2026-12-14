import { describe, expect, it } from "vitest";
import { outsideCampaignRows } from "./x-outside-campaigns";
import { campaignPageHref } from "./growth-console";

const camp = (id: string, over: Record<string, unknown> = {}) => ({ id, name: `C${id}`, status: "PAUSED", dailyBudgetAmountLocalMicro: 5_000_000, fundingInstrumentId: "fi1", ...over }) as never;
const funding = [{ id: "fi1", type: "CC", currency: "usd", description: "Visa", status: "ACTIVE" }] as never;

describe("outsideCampaignRows", () => {
  it("lists only campaigns Peakhour has no record of, each with its ad account, read-only figures and X's own daily budget", () => {
    const rows = outsideCampaignRows([
      { account: { id: "a1", name: "Shop" }, campaigns: [camp("1", { onRecord: false }), camp("2", { onRecord: true }), camp("3")], funding },
      { account: { id: "a2", name: "Other login account" }, campaigns: [camp("4", { onRecord: false, status: "ACTIVE" })], funding },
    ]);
    expect(rows.map((r) => [r.id, r.outside])).toEqual([["1", { account: "a1", accountName: "Shop" }], ["4", { account: "a2", accountName: "Other login account" }]]);
    expect(rows[0]).toMatchObject({ platform: "x", status: "paused", dailyBudget: { value: 5, currency: "USD" }, spend: { absent: "outside_peakhour" } });
    expect(rows[1]!.status).toBe("active");
  });
  it("never shows a budget with no readable currency as a bare number", () => {
    const [r] = outsideCampaignRows([{ account: { id: "a1", name: "Shop" }, campaigns: [camp("1", { onRecord: false })], funding: null }]);
    expect(r!.dailyBudget).toEqual({ absent: "currency_not_recorded" });
  });
  it("opens in the campaign's own account, and a campaign of Peakhour's keeps its plain link", () => {
    const [r] = outsideCampaignRows([{ account: { id: "a 1", name: "Shop" }, campaigns: [camp("9", { onRecord: false })], funding }]);
    expect(campaignPageHref(r!)).toBe("/dashboard/growth/campaigns/9?channel=x&account=a%201");
    expect(campaignPageHref({ platform: "x", id: "row", platformCampaignId: "9" })).toBe("/dashboard/growth/campaigns/9?channel=x");
  });
  it("★leaves out a campaign another Peakhour business holds in a shared ad account: it is not made outside Peakhour", () => {
    const rows = outsideCampaignRows([{ account: { id: "a1", name: "Shared" }, campaigns: [camp("1", { onRecord: false, heldByAnotherBusiness: true }), camp("2", { onRecord: false })], funding }]);
    expect(rows.map((r) => r.id)).toEqual(["2"]);
  });
});
