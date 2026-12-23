import { describe, expect, it } from "vitest";
import { groupByPlan, isListNarrowed } from "./campaign-plan-group";
import { draftPlan, type CampaignPlan, type PlanChannelResult } from "@/lib/api/campaign-plan";
import type { CampaignRow } from "./growth-console";

const base = draftPlan({ goal: "orders", text: "Hampers", budget: 1000 }, { id: "p1", now: new Date("2026-12-05T00:00:00Z"), currency: "INR", connections: {} });
const plan = (id: string, status: CampaignPlan["status"], channels: PlanChannelResult[]): CampaignPlan => ({ ...base, id, name: `Plan ${id}`, status, start: { at: "x", outcome: "all_started", channels } });
const row = (platform: CampaignRow["platform"], id: string, spend?: number, currency = "INR") => ({ platform, id, name: `${platform}-${id}`, status: "active", spend: spend === undefined ? { absent: "no_data" } : { value: spend, currency } }) as unknown as CampaignRow;

describe("groupByPlan", () => {
  it("groups each plan's channel campaigns under it and leaves the rest alone", () => {
    const rows = [row("meta", "m1", 100), row("google_ads", "g1", 50), row("google_ads", "g2", 25), row("linkedin", "free", 5)];
    const p = plan("p1", "started", [{ channel: "meta", state: "started", platformCampaignId: "m1" }, { channel: "google", state: "started", campaignIds: ["g1", "g2"] }]);
    const { groups, rest } = groupByPlan(rows, [p]);
    expect(groups).toHaveLength(1);
    expect(groups[0]!.items.map((i) => i.row.id)).toEqual(["m1", "g1", "g2"]);
    expect(groups[0]!.spend).toEqual({ value: 175, currency: "INR" });
    expect(rest.map((r) => r.id)).toEqual(["free"]);
  });

  it("★a campaign of another channel that shares an id is never pulled in", () => {
    const { groups, rest } = groupByPlan([row("linkedin", "m1", 5)], [plan("p1", "started", [{ channel: "meta", state: "started", platformCampaignId: "m1" }])]);
    expect(groups).toEqual([]);
    expect(rest).toHaveLength(1);
  });

  it("a plan with no campaign in the list is not a group, and a plan not started or tried is never one", () => {
    expect(groupByPlan([row("meta", "other")], [plan("p1", "started", [{ channel: "meta", state: "started", platformCampaignId: "m1" }])]).groups).toEqual([]);
    expect(groupByPlan([row("meta", "m1")], [{ ...plan("p2", "draft", [{ channel: "meta", state: "started", platformCampaignId: "m1" }]) }]).groups).toEqual([]);
  });

  it("★round 11: a `starting` plan with no campaign rows yet is a header-only group, so a fresh Start is always listed; a started plan with none still is not", () => {
    const fresh = plan("p9", "starting", []);
    const { groups } = groupByPlan([row("meta", "other")], [fresh]);
    expect(groups).toHaveLength(1);
    expect(groups[0]!.items).toEqual([]);
    expect(groups[0]!.spend).toBeUndefined();
    expect(groupByPlan([row("meta", "other")], [plan("p8", "started", [])]).groups).toEqual([]);
  });

  it("★spend is summed only when every campaign reports it in one currency", () => {
    const p = plan("p1", "started", [{ channel: "meta", state: "started", platformCampaignId: "m1" }, { channel: "google", state: "started", campaignId: "g1" }]);
    expect(groupByPlan([row("meta", "m1", 10), row("google_ads", "g1", 5, "USD")], [p]).groups[0]!.spend).toBeUndefined();
    expect(groupByPlan([row("meta", "m1", 10), row("google_ads", "g1")], [p]).groups[0]!.spend).toBeUndefined();
  });

  it("a campaign belongs to one plan only", () => {
    const a = plan("p1", "started", [{ channel: "meta", state: "started", platformCampaignId: "m1" }]);
    const b = plan("p2", "start_failed", [{ channel: "meta", state: "rolled_back", platformCampaignId: "m1" }]);
    const { groups } = groupByPlan([row("meta", "m1", 1)], [a, b]);
    expect(groups.map((g) => g.plan.id)).toEqual(["p1"]);
  });
});

describe("isListNarrowed (round 11)", () => {
  const none = { filter: "all", search: "", more: {}, account: "", onDefaultWindow: true };
  it("is false by default, and for a search of only spaces", () => {
    expect(isListNarrowed(none)).toBe(false);
    expect(isListNarrowed({ ...none, search: "   " })).toBe(false);
  });
  it.each([
    ["a platform chip", { filter: "meta" }],
    ["the Running chip", { filter: "running" }],
    ["a search", { search: "hampers" }],
    ["a More status", { more: { status: "paused" } }],
    ["a More goal", { more: { goal: "orders" } }],
    ["an ad account", { account: "act_1" }],
    ["a window other than the default", { onDefaultWindow: false }],
  ])("★%s narrows the list", (_label, over) => {
    expect(isListNarrowed({ ...none, ...over })).toBe(true);
  });
});
