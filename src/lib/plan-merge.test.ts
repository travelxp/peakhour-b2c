import { describe, expect, it } from "vitest";
import { draftPlan, type CampaignPlan } from "@/lib/api/campaign-plan";
import { mergePlans, serverWords } from "./plan-merge";

const base = (): CampaignPlan => ({ ...draftPlan({ goal: "leads", text: "Sell hampers", budget: 30000 }, { id: "p1", now: new Date("2026-12-05T00:00:00Z"), currency: "INR", connections: { meta: "connected", google: "absent", linkedin: "absent", x: "absent" } as never }), updatedAt: "2026-12-05T01:00:00Z", channelSettings: { meta: { age_min: 20 } } });
const with_ = (p: CampaignPlan, over: Partial<CampaignPlan>): CampaignPlan => ({ ...p, ...over });

describe("mergePlans (three-way, per field)", () => {
  it("a field only the person changed is kept, and a field only the server changed is taken", () => {
    const b = base();
    const r = mergePlans(b, with_(b, { name: "Mine" }), with_(b, { budget: 99, updatedAt: "2026-12-05T01:05:00Z" }));
    expect(r.plan.name).toBe("Mine");
    expect(r.plan.budget).toBe(99);
    expect(r.plan.updatedAt).toBe("2026-12-05T01:05:00Z");
    expect(r.conflicts).toEqual([]);
  });
  it("a field changed on both sides keeps the server's value and is named, never silently overwritten", () => {
    const b = base();
    const r = mergePlans(b, with_(b, { budget: 111, name: "Mine" }), with_(b, { budget: 222, updatedAt: "2026-12-05T01:05:00Z" }));
    expect(r.plan.budget).toBe(222);
    expect(r.plan.name).toBe("Mine");
    expect(r.conflicts).toEqual(["the budget"]);
  });
  it("the same change on both sides is no conflict", () => {
    const b = base();
    const r = mergePlans(b, with_(b, { budget: 5 }), with_(b, { budget: 5 }));
    expect(r.plan.budget).toBe(5);
    expect(r.conflicts).toEqual([]);
  });
  it("settings merge one at a time: Ask's setting and the person's other setting both survive; the same setting on both sides is a conflict", () => {
    const b = base();
    const mine = with_(b, { channelSettings: { meta: { age_min: 30, age_max: 60 } } });
    const theirs = with_(b, { channelSettings: { meta: { age_min: 25 } } });
    const r = mergePlans(b, mine, theirs);
    expect(r.plan.channelSettings).toEqual({ meta: { age_min: 25, age_max: 60 } });
    expect(r.conflicts).toEqual(["meta age_min"]);
    const ask = mergePlans(b, with_(b, { channelSettings: { meta: { age_min: 20, age_max: 60 } } }), with_(b, { channelSettings: { meta: { age_min: 20, gender: "all" as never } } }));
    expect(ask.plan.channelSettings).toEqual({ meta: { age_min: 20, age_max: 60, gender: "all" } });
    expect(ask.conflicts).toEqual([]);
  });
  it("a setting the person removed stays removed when the server did not touch it", () => {
    const b = base();
    const r = mergePlans(b, with_(b, { channelSettings: {} }), with_(b, { name: "Theirs" }));
    expect(r.plan.channelSettings).toEqual({});
    expect(r.plan.name).toBe("Theirs");
  });
  it("two date fields in conflict are named once", () => {
    const b = base();
    const r = mergePlans(b, with_(b, { startDate: "2026-12-20", endDate: "2026-12-30" }), with_(b, { startDate: "2026-12-11", endDate: "2026-12-31" }));
    expect(r.conflicts).toEqual(["the dates"]);
  });

  const withApps = (p: CampaignPlan, over: Record<string, boolean>): CampaignPlan => ({ ...p, apps: { ...p.apps, ...Object.fromEntries(Object.entries(over).map(([k, on]) => [k, { ...p.apps[k as keyof typeof p.apps], on }])) } }) as CampaignPlan;
  it("★ apps merge one app at a time: I turn one on, the server turns another on, both stay", () => {
    const b = withApps(base(), { tiktok: false, linkedin: false });
    const r = mergePlans(b, withApps(b, { tiktok: true }), withApps(b, { linkedin: true, google_search: true }));
    expect(r.plan.apps.tiktok?.on).toBe(true);
    expect(r.plan.apps.linkedin?.on).toBe(true);
    expect(r.plan.apps.google_search?.on).toBe(true);
  });
  it("★ channel shares merge one channel at a time", () => {
    const b = { ...base(), channelShares: { meta: 60, google: 40 } } as CampaignPlan;
    const r = mergePlans(b, { ...b, channelShares: { meta: 70, google: 40 } } as CampaignPlan, { ...b, name: "T" } as CampaignPlan);
    expect(r.plan.channelShares).toEqual({ meta: 70, google: 40 });
    expect(r.conflicts).toEqual([]);
    const c = mergePlans(b, { ...b, channelShares: { meta: 70, google: 40 } } as CampaignPlan, { ...b, channelShares: { meta: 55, google: 40 } } as CampaignPlan);
    expect(c.plan.channelShares).toEqual({ meta: 55, google: 40 });
    expect(c.conflicts).toEqual(["the meta share"]);
  });
  it("★ a merge that makes the dates invalid is reported as invalid, naming the field; each side alone was fine", () => {
    const b = { ...base(), startDate: "2026-12-10", endDate: "2026-12-20" } as CampaignPlan;
    const r = mergePlans(b, { ...b, startDate: "2026-12-25", endDate: "2026-12-30" } as CampaignPlan, { ...b, endDate: "2026-12-22" } as CampaignPlan);
    expect(r.invalid).toEqual(["the dates"]);
  });
  it("★ a merge that leaves a budget split that no longer matches the channels is invalid; one that was already odd on a side is not blamed on the merge", () => {
    const b = withApps(withApps(base(), { instagram: true, facebook: true, google_search: false, linkedin: false }), { google_shopping: false, youtube: false, x: false });
    const start = { ...b, channelShares: { meta: 100 } } as CampaignPlan;
    const mine = { ...withApps(start, { google_search: true }), channelShares: { meta: 60, google: 40 } } as CampaignPlan;
    const theirs = { ...withApps(start, { linkedin: true }), channelShares: { meta: 80, linkedin: 20 } } as CampaignPlan;
    expect(mergePlans(start, mine, theirs).invalid).toEqual(["the budget split"]);
    expect(mergePlans(start, { ...start, name: "x" } as CampaignPlan, start).invalid).toEqual([]);
  });
});

describe("serverWords (round 3)", () => {
  it("says what the saved plan has for each invalid field", () => {
    const t = { ...base(), startDate: "2026-12-05", endDate: "2026-12-12", budget: 500, channelShares: { meta: 70, google: 30 }, offer: { kind: "percent", value: 10 } } as unknown as CampaignPlan;
    expect(serverWords(["the dates", "the budget", "the budget split", "the offer"], t, (n) => `₹${n.toFixed(2)}`)).toEqual([
      "the dates: the saved plan has 5 Dec to 12 Dec",
      "the budget: the saved plan has ₹500.00",
      "the budget split: the saved plan has meta 70%, google 30%",
      "the offer: the saved plan has percent 10",
    ]);
  });
  it("writes the budget with its currency when no formatter is given", () => {
    expect(serverWords(["the budget"], { ...base(), budget: 500, currency: "INR" } as CampaignPlan)[0]).toMatch(/₹|INR/);
  });
});
