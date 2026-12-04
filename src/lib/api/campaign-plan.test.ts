import { describe, expect, it } from "vitest";
import {
  PLAN_API_GAPS, PlanDraftStore, activeApps, activeChannels, channelBudget, dailySpend, draftPlan, isPlan, newPlanId, planDays, planName, preflight, preflightSummary,
  sharePercents, splitBudget, startPlan, startSummary, toggleApp, type CampaignPlan, type ConnectionMap, type PreflightContext,
} from "./campaign-plan";

const NOW = new Date("2026-12-05T09:00:00Z");
const ALL: ConnectionMap = { meta: "connected", google: "connected", linkedin: "connected", x: "connected" };
function plan(over: Partial<Parameters<typeof draftPlan>[0]> = {}, conns: ConnectionMap = ALL): CampaignPlan {
  return draftPlan({ goal: "leads", text: "Sell hampers to companies", budget: 30000, ...over }, { id: "p1", now: NOW, currency: "INR", connections: conns, endDate: "2026-12-20" });
}
const money = (n: number) => `₹${n}`;
const ctxOk: PreflightContext = { connections: ALL, declaration: "ok", monthlyLeft: 50000, overlapping: [], approvedCreativesByChannel: { meta: 1, google: 1 } };

describe("budget maths", () => {
  it("splits a budget exactly, with no cent lost", () => {
    for (const total of [30000, 1, 7, 99999, 100]) {
      const parts = splitBudget(total, ["instagram", "facebook", "google_search", "google_shopping", "linkedin"]);
      expect(Object.values(parts).reduce((a, b) => a + b, 0)).toBe(total);
    }
  });
  it("turns shares into percentages that add to 100", () => {
    const p = sharePercents(30000, ["instagram", "facebook", "google_search", "google_shopping", "linkedin"]);
    expect(Object.values(p).reduce((a, b) => a + b, 0)).toBe(100);
  });
  it("gives nothing to split when nothing is on or no budget is set", () => {
    expect(splitBudget(1000, [])).toEqual({});
    expect(splitBudget(0, ["instagram"])).toEqual({});
  });
  it("counts days inclusive and a daily spend that matches the total", () => {
    expect(planDays("2026-12-04", "2026-12-20")).toBe(17);
    expect(planDays("2026-12-20", "2026-12-04")).toBe(0);
    expect(dailySpend(30000, "2026-12-04", "2026-12-20")).toBeCloseTo(1764.71, 2);
    expect(dailySpend(30000, "2026-12-20", "2026-12-04")).toBe(0);
  });
  it("keeps the total when a channel is turned off: the others share it", () => {
    const p = plan();
    const before = splitBudget(p.budget, activeApps(p));
    const off = toggleApp(p, "linkedin", false);
    const after = splitBudget(off.budget, activeApps(off));
    expect(Object.values(before).reduce((a, b) => a + b, 0)).toBe(30000);
    expect(Object.values(after).reduce((a, b) => a + b, 0)).toBe(30000);
    expect(after.linkedin).toBeUndefined();
  });
  it("sums the apps of one channel: Instagram and Facebook are one Meta budget", () => {
    const p = plan();
    const parts = splitBudget(p.budget, activeApps(p));
    expect(channelBudget(p, "meta")).toBe((parts.instagram ?? 0) + (parts.facebook ?? 0));
  });
});

describe("draftPlan", () => {
  it("switches on only recommended apps that are connected, and says why the rest are off", () => {
    const p = plan({}, { meta: "connected", google: "absent", linkedin: "absent", x: "absent" });
    expect(activeApps(p).sort()).toEqual(["facebook", "instagram"]);
    expect(p.apps.google_search).toEqual({ on: false, note: "Not connected yet" });
  });
  it("never switches TikTok on, even by toggle", () => {
    const p = toggleApp(plan(), "tiktok", true);
    expect(p.apps.tiktok.on).toBe(false);
    expect(plan().apps.tiktok.note).toBe("Not available yet");
  });
  it("drafts from the goal alone and names it", () => {
    const p = plan({ text: "", goal: "leads" });
    expect(p.name).toBe("More leads");
    expect(activeApps(p)).toContain("linkedin");
  });
  it("names the plan from the product part of the brief", () => {
    expect(planName({ goal: "orders", text: "Sell Christmas hampers to companies in Kochi" })).toBe("Christmas hampers");
  });
  it("starts the dates today and uses the brief's budget, else none", () => {
    expect(plan().startDate).toBe("2026-12-05");
    expect(plan({ budget: undefined }).budget).toBe(0);
  });
  it("lists the channels it creates on", () => {
    expect(activeChannels(plan()).sort()).toEqual(["google", "linkedin", "meta"]);
  });
});

describe("preflight", () => {
  it("passes a complete plan without calling unchecked things clear", () => {
    const checks = preflight(plan(), ctxOk, money);
    const s = preflightSummary(checks);
    expect(s.blocking).toBe(0);
    expect(checks.find((c) => c.id === "stock")!.state).toBe("unknown");
    expect(checks.find((c) => c.id === "sizes")!.state).toBe("unknown");
    expect(s.clear).toBeLessThan(s.total);
  });
  it("blocks a plan above the monthly limit and says by how much is left", () => {
    const c = preflight(plan(), { ...ctxOk, monthlyLeft: 10000 }, money).find((x) => x.id === "limit")!;
    expect(c.state).toBe("fail");
    expect(c.detail).toContain("₹10000");
  });
  it("says it could not read the limit instead of passing it", () => {
    expect(preflight(plan(), { ...ctxOk, monthlyLeft: null }, money).find((x) => x.id === "limit")!.state).toBe("unknown");
  });
  it("blocks on a missing declaration and on an unconnected channel", () => {
    const c = preflight(plan(), { ...ctxOk, declaration: "missing", connections: { ...ALL, linkedin: "absent" } }, money);
    expect(c.find((x) => x.id === "declaration")!.state).toBe("fail");
    expect(c.find((x) => x.id === "connect:linkedin")!.state).toBe("fail");
  });
  it("warns on an expired connection and on a campaign that overlaps", () => {
    const c = preflight(plan(), { ...ctxOk, connections: { ...ALL, google: "needs_reauth" }, overlapping: [{ id: "c1", name: "Old hampers", channel: "meta" }] }, money);
    expect(c.find((x) => x.id === "connect:google")!.state).toBe("warn");
    expect(c.find((x) => x.id === "overlap:c1")!.text).toContain("Old hampers");
  });
  it("blocks a plan with no budget, no channel, or dates that run backwards", () => {
    expect(preflight({ ...plan(), budget: 0 }, ctxOk, money).find((x) => x.id === "budget")!.state).toBe("fail");
    expect(preflight({ ...plan(), startDate: "2026-12-21" }, ctxOk, money).find((x) => x.id === "dates")!.state).toBe("fail");
    const none = plan({}, { meta: "absent", google: "absent", linkedin: "absent", x: "absent" });
    expect(preflight(none, ctxOk, money).find((x) => x.id === "channels")!.state).toBe("fail");
  });
  it("warns when a channel has no approved ad", () => {
    expect(preflight(plan(), { ...ctxOk, approvedCreativesByChannel: { meta: 1 } }, money).find((x) => x.id === "creatives")!.state).toBe("warn");
    expect(preflight(plan(), { ...ctxOk, approvedCreativesByChannel: null }, money).find((x) => x.id === "creatives")!.state).toBe("unknown");
  });
});

describe("starting", () => {
  it("states daily and total spend and where", () => {
    const text = startSummary(plan(), money, (k) => k);
    expect(text).toContain("about ₹1875 a day");
    expect(text).toContain("never more than ₹30000 in all");
    expect(text).toContain("instagram");
  });
  it("never claims a start: there is no api to create it on every channel", () => {
    const r = startPlan(plan());
    expect(r.kind).toBe("not_available");
    expect(r.gap.row).toBe("CA-3");
    expect(r.planId).toBe("p1");
  });
  it("lists the missing api rows", () => {
    expect(Object.keys(PLAN_API_GAPS)).toEqual(expect.arrayContaining(["draft", "words", "limit", "forecast", "start", "started", "settings_write", "changes"]));
  });
});

class MemoryStorage {
  data = new Map<string, string>();
  getItem(k: string) { return this.data.get(k) ?? null; }
  setItem(k: string, v: string) { this.data.set(k, v); }
}

describe("PlanDraftStore", () => {
  it("saves, lists newest first, reads and removes", () => {
    const mem = new MemoryStorage();
    const s = new PlanDraftStore("b1", mem);
    s.save(plan({ text: "Sell tea" }));
    s.save({ ...plan({ text: "Sell soap" }), id: "p2" });
    expect(s.list().map((p) => p.id).sort()).toEqual(["p1", "p2"]);
    expect(s.get("p2")?.name).toBe("Soap");
    s.remove("p1");
    expect(s.list().map((p) => p.id)).toEqual(["p2"]);
  });
  it("keeps businesses apart and drops a corrupt entry", () => {
    const mem = new MemoryStorage();
    new PlanDraftStore("b1", mem).save(plan());
    expect(new PlanDraftStore("b2", mem).list()).toEqual([]);
    mem.setItem("ph:growth-plan-drafts:b3", "{not json");
    expect(new PlanDraftStore("b3", mem).list()).toEqual([]);
    mem.setItem("ph:growth-plan-drafts:b4", JSON.stringify([{ id: 1 }, plan()]));
    expect(new PlanDraftStore("b4", mem).list()).toHaveLength(1);
  });
  it("does nothing without storage", () => {
    const s = new PlanDraftStore("b1", null);
    s.save(plan());
    expect(s.list()).toEqual([]);
  });
  it("recognises a plan and mints distinct ids", () => {
    expect(isPlan(plan())).toBe(true);
    expect(isPlan({})).toBe(false);
    expect(newPlanId(NOW)).not.toBe(newPlanId(NOW));
  });
});
