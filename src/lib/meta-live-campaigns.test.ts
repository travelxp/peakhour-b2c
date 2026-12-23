import { describe, expect, it } from "vitest";
import type { CampaignRow } from "./growth-console";
import { filterByMetaAccount, mergeMetaLive, metaLiveKey, type MetaAccountRead } from "./meta-live-campaigns";

const row = (id: string, platform: string, over: Record<string, unknown> = {}) => ({ id, platform, platformCampaignId: `p${id}`, name: `C ${id}`, status: "active", spend: { value: 10, currency: "INR" }, outcomes: { value: 1 }, efficiency: { value: 1 }, sales: { value: 1 }, dailyBudget: { value: 1, currency: "INR" }, ...over }) as unknown as CampaignRow;
const camp = (id: string, over: Record<string, unknown> = {}) => ({ id, name: `Live ${id}`, status: "ACTIVE", objective: "x", dailyBudget: "50000", createdTime: "", updatedTime: "", ...over }) as never;
const acct = (id: string, pauseOnly = false) => ({ id, name: `Account ${id}`, currency: "INR", pauseOnly });
const reads = (...r: Array<{ account: ReturnType<typeof acct>; campaigns: unknown[] }>): MetaAccountRead[] => r.map((x) => ({ account: { id: x.account.id, name: x.account.name, currency: x.account.currency }, campaigns: x.campaigns as never, pauseOnly: x.account.pauseOnly }));

describe("mergeMetaLive", () => {
  it("★a Peakhour row takes Meta's status now and names its ad account; a campaign made in Meta Ads Manager is an extra row marked outside, with the window's spend when Meta gave it", () => {
    const base = [row("1", "meta"), row("2", "google_ads")];
    const { rows, live } = mergeMetaLive(base, reads({ account: acct("act_1"), campaigns: [camp("p1", { status: "PAUSED", onRecord: true }), camp("m9", { onRecord: false }), camp("m10", { onRecord: false })] }), new Map([["m9", { spend: 1200 }]]));
    expect(rows.map((r) => r.id)).toEqual(["1", "2", "m9", "m10"]);
    expect(rows[0]).toMatchObject({ status: "paused" });
    expect(rows[1]).toBe(base[1]);
    expect(live.get(metaLiveKey(base[0]!))).toMatchObject({ account: "act_1", status: "PAUSED", pauseOnly: false });
    expect(rows[2]).toMatchObject({ platform: "meta", name: "Live m9", outside: { account: "act_1", accountName: "Account act_1" }, spend: { value: 1200, currency: "INR" }, dailyBudget: { value: 500, currency: "INR" } });
    // No figure from Meta: said, never 0.
    expect(rows[3]!.spend).toEqual({ absent: expect.stringMatching(/Made in Meta Ads Manager/) });
    expect(rows[3]!.sales).toEqual({ absent: expect.stringMatching(/Made in Meta Ads Manager/) });
  });
  it("a deleted campaign is not listed; one Peakhour has on record but its list does not carry is not made an outside row; an unmatched Peakhour row keeps its own status", () => {
    const base = [row("1", "meta", { platformCampaignId: "gone" })];
    const { rows, live } = mergeMetaLive(base, reads({ account: acct("act_1"), campaigns: [camp("d1", { status: "DELETED", onRecord: false }), camp("r1", { onRecord: true })] }), new Map());
    expect(rows).toEqual(base);
    expect(live.size).toBe(0);
  });
  it("a pause-only account's rows are marked so", () => {
    const { live } = mergeMetaLive([], reads({ account: acct("act_9", true), campaigns: [camp("m1", { onRecord: false })] }), new Map());
    expect([...live.values()]).toEqual([expect.objectContaining({ account: "act_9", pauseOnly: true })]);
  });
});

describe("status", () => {
  it("★Meta's status replaces Peakhour's only when Meta reports paused or archived; Peakhour's own words (learning, over target, limited) are kept", () => {
    const base = [row("1", "meta", { status: "learning" }), row("2", "meta", { status: "limited" }), row("3", "meta", { status: "active" }), row("4", "meta", { status: "active" })];
    const { rows } = mergeMetaLive(base, reads({ account: acct("act_1"), campaigns: [camp("p1", { status: "ACTIVE" }), camp("p2", { status: "ACTIVE" }), camp("p3", { status: "PAUSED" }), camp("p4", { status: "ARCHIVED" })] }), new Map());
    expect(rows.map((r) => r.status)).toEqual(["learning", "limited", "paused", "archived"]);
  });
  it("★Meta says active while Peakhour's row says paused or ended: Meta's word is taken, so the pill and the Pause / Switch on button agree", () => {
    const base = [row("1", "meta", { status: "paused" }), row("2", "meta", { status: "ended" }), row("3", "meta", { status: "learning" })];
    const { rows, live } = mergeMetaLive(base, reads({ account: acct("act_1"), campaigns: [camp("p1", { status: "ACTIVE" }), camp("p2", { status: "ACTIVE" }), camp("p3", { status: "ACTIVE" })] }), new Map());
    expect(rows.map((r) => r.status)).toEqual(["active", "active", "learning"]);
    expect(live.get(metaLiveKey(base[0]!))!.status).toBe("ACTIVE");
  });
});

describe("filterByMetaAccount", () => {
  it("keeps other channels' rows; a Meta row only in that account", () => {
    const base = [row("1", "meta"), row("2", "meta"), row("3", "google_ads")];
    const live = new Map([[metaLiveKey(base[0]!), { account: "act_1", accountName: "A", status: "ACTIVE", pauseOnly: false }], [metaLiveKey(base[1]!), { account: "act_2", accountName: "B", status: "ACTIVE", pauseOnly: false }]]);
    expect(filterByMetaAccount(base, live, "act_2").map((r) => r.id)).toEqual(["2", "3"]);
    expect(filterByMetaAccount(base, live, "").map((r) => r.id)).toEqual(["1", "2", "3"]);
  });
  it("a plan waiting on you has no account, so an account filter leaves it in", () => {
    const base = [row("1", "meta"), { ...row("plan:p", "meta"), waiting: { href: "/x", channels: ["meta" as const] } }];
    expect(filterByMetaAccount(base, new Map(), "act_2").map((r) => r.id)).toEqual(["plan:p"]);
  });
});
