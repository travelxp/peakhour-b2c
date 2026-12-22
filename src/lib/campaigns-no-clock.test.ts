import { describe, expect, it } from "vitest";
import { googleClocklessRows, linkedinClocklessRows, metaClocklessRows, tiktokClocklessRows, xClocklessRows } from "./campaigns-no-clock";

describe("campaigns listed without figures (no business time zone)", () => {
  it("★Instagram and Facebook: every live campaign of an enabled account, its page opening in that account; deleted ones left out", () => {
    const rows = metaClocklessRows([{ account: { id: "act_1", name: "Main", currency: "INR" }, pauseOnly: false, campaigns: [
      { id: "m1", name: "Reach", status: "ACTIVE", objective: "x", createdTime: "", updatedTime: "" },
      { id: "m2", name: "Gone", status: "DELETED", objective: "x", createdTime: "", updatedTime: "" },
      { id: "m3", name: "Made in Ads Manager", status: "PAUSED", objective: "x", createdTime: "", updatedTime: "", onRecord: false },
    ] }]);
    expect(rows.map((r) => [r.name, r.status])).toEqual([["Reach", "active"], ["Made in Ads Manager", "paused"]]);
    expect(rows[0]!.href).toBe("/dashboard/growth/campaigns/m1?channel=meta&account=act_1");
  });

  it("X opens in its ad account", () => {
    const rows = xClocklessRows([{ account: { id: "x1", name: "X main" }, funding: null, campaigns: [{ id: "c1", name: "Launch", status: "ACTIVE" } as never] }]);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.href).toBe("/dashboard/growth/campaigns/c1?channel=x&account=x1");
  });

  it("★Google lists a campaign with no ad account on file (opening its pause-only page), and leaves out a removed or finished one", () => {
    const rows = googleClocklessRows([
      { id: "g1", name: "With account", status: "active", adAccountId: "123", platformCampaignId: "7", createdAt: "" },
      { id: "g2", name: "No account", status: "paused", platformCampaignId: "8", createdAt: "" },
      { id: "g3", name: "Removed", status: "archived", removedAt: "2026-12-01", createdAt: "" },
      { id: "g4", name: "Done", status: "completed", createdAt: "" },
      { id: "g5", name: "Never created in Google", status: "draft", createdAt: "" },
    ]);
    expect(rows.map((r) => r.name)).toEqual(["With account", "No account"]);
    expect(rows[1]!.href).toBe("/dashboard/growth/campaigns/g2?channel=google");
  });

  it("LinkedIn opens by its row id", () => {
    const rows = linkedinClocklessRows([{ _id: "l1", platform: "linkedin", name: "Boost", status: "active" } as never, { _id: "l2", platform: "linkedin", name: "Old", status: "archived" } as never]);
    expect(rows.map((r) => [r.name, r.href])).toEqual([["Boost", "/dashboard/growth/campaigns/l1?channel=linkedin"]]);
  });

  it("TikTok lists confirmed campaigns by row id and leaves out one TikTok has not confirmed", () => {
    const rows = tiktokClocklessRows([{ id: "t1", name: "A", status: "active", confirmed: true }, { id: "t2", name: "B", status: "draft", confirmed: false }]);
    expect(rows.map((r) => [r.name, r.href])).toEqual([["A", "/dashboard/growth/campaigns/t1?channel=tiktok"]]);
  });
});
