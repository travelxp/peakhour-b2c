import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ calls: [] as Array<{ method: string; path: string; body?: unknown; headers?: Record<string, string>; params?: Record<string, string> }> }));
vi.mock("@/lib/api", () => {
  class ApiError extends Error {
    constructor(public code: string, message: string, public status: number, public requestId?: string, public details?: unknown) { super(message); }
  }
  const rec = (method: string) => async (path: string, body?: unknown, headers?: Record<string, string>) => { h.calls.push({ method, path, body, headers }); return {}; };
  return {
    ApiError,
    newActionKey: () => ({ "Idempotency-Key": "click-1" }),
    api: {
      get: async (path: string, params?: Record<string, string>) => { h.calls.push({ method: "GET", path, params }); return {}; },
      post: rec("POST"), put: rec("PUT"), delete: async (path: string) => { h.calls.push({ method: "DELETE", path }); return {}; },
    },
  };
});

const { ApiError } = await import("@/lib/api");
const {
  PLAN_API_GAPS, activeApps, activeChannels, applyWords, channelBudget, channelStateWord, connectedChannels, dailySpend, draftPlan, focusChannelFrom, forecastReason, planApi, planDays, planName, planToBody,
  planUnclearQuestion, preflight, preflightSummary, profitGuardReason, sharePercents, splitBudget, startHeadline, startSummary, toggleApp, withFocusChannel,
} = await import("./campaign-plan");
type CampaignPlan = import("./campaign-plan").CampaignPlan;
type ConnectionMap = import("./campaign-plan").ConnectionMap;
type PreflightContext = import("./campaign-plan").PreflightContext;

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
  it("keeps only the gaps that still have no endpoint", () => {
    expect(Object.keys(PLAN_API_GAPS).sort()).toEqual(["changes", "settings_write"]);
  });
  it("words every channel state, and the outcome, without leaning on colour", () => {
    for (const st of ["started", "created_paused", "refused", "needs", "not_available", "rolled_back", "rollback_failed", "skipped"] as const) expect(channelStateWord(st).word.length).toBeGreaterThan(3);
    expect(channelStateWord("rollback_failed").tone).toBe("crit");
    expect(startHeadline("rolled_back")).toContain("Nothing is spending");
    expect(startHeadline("nothing_created")).toContain("Nothing was created");
  });
});

describe("applyWords", () => {
  it("changes only the fields the sentence gave", () => {
    const p = plan();
    const next = applyWords(p, { budget: 12000, appsOff: ["linkedin"] });
    expect(next.budget).toBe(12000);
    expect(next.apps.linkedin.on).toBe(false);
    expect(next.apps.instagram.on).toBe(p.apps.instagram.on);
    expect(next.startDate).toBe(p.startDate);
    expect(next.name).toBe(p.name);
  });
  it("takes a goal, name, offer and dates, and never turns TikTok on", () => {
    const next = applyWords(plan(), { goal: "orders", name: "Hampers", offer: "Free delivery", startDate: "2026-12-10", endDate: "2026-12-24", appsOn: ["tiktok", "x"] });
    expect(next).toMatchObject({ name: "Hampers", startDate: "2026-12-10", endDate: "2026-12-24" });
    expect(next.brief).toMatchObject({ goal: "orders", offer: "Free delivery" });
    expect(next.apps.tiktok.on).toBe(false);
    expect(next.apps.x.on).toBe(true);
  });
  it("never leaves the end date before the start", () => {
    expect(applyWords(plan(), { startDate: "2027-01-10" }).endDate).toBe("2027-01-10");
  });
  it("lists only connected channels for the sentence", () => {
    expect(connectedChannels({ meta: "connected", google: "needs_reauth", linkedin: "absent", x: "connected" }).sort()).toEqual(["meta", "x"]);
    expect(connectedChannels(null)).toEqual([]);
  });
});

describe("a plan that starts from one channel", () => {
  it("reads only the channels a link may name", () => {
    expect(focusChannelFrom("linkedin")).toBe("linkedin");
    expect(focusChannelFrom("tiktok")).toBeNull();
    expect(focusChannelFrom(null)).toBeNull();
  });
  it("turns that channel's main app on when it is connected, and does nothing when it is not", () => {
    const off = toggleApp(plan(), "linkedin", false);
    expect(withFocusChannel(off, "linkedin", ALL).apps.linkedin.on).toBe(true);
    expect(withFocusChannel(off, "linkedin", { ...ALL, linkedin: "absent" })).toBe(off);
    expect(withFocusChannel(off, null, ALL)).toBe(off);
  });
});

describe("reads with nothing to say", () => {
  it("gives a sentence for every reason, never a number", () => {
    for (const r of ["no_store", "no_orders", "no_costs", undefined] as const) expect(profitGuardReason(r)).not.toMatch(/\d/);
    expect(forecastReason("no_budget")).toContain("budget");
    expect(forecastReason("no_history")).toContain("past campaigns");
  });
});

describe("the server calls", () => {
  beforeEach(() => { h.calls.length = 0; });

  it("saves a plan without the fields the server owns", () => {
    const body = planToBody({ ...plan(), status: "started", abandonAt: "x", start: { at: "x", outcome: "all_started", channels: [] } });
    for (const k of ["id", "abandonAt", "start", "createdAt", "updatedAt"]) expect(body).not.toHaveProperty(k);
    expect(body.status).toBe("draft");
    expect(planToBody({ ...plan(), status: "saved_paused" }).status).toBe("saved_paused");
  });
  it("sends a LinkedIn post only when one is set, and drops an empty offer", () => {
    expect(planToBody(plan())).not.toHaveProperty("boostPostUrn");
    expect(planToBody({ ...plan(), boostPostUrn: " urn:li:share:123 " }).boostPostUrn).toBe("urn:li:share:123");
    expect(planToBody({ ...plan(), brief: { ...plan().brief, offer: "  " } }).brief).not.toHaveProperty("offer");
  });
  it("calls the plan routes", async () => {
    const p = plan();
    await planApi.list();
    await planApi.get("a b");
    await planApi.create(p);
    await planApi.update(p);
    await planApi.remove("p1");
    await planApi.profitGuard("INR");
    await planApi.forecast("p1");
    await planApi.start("p1");
    expect(h.calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      "GET /v1/growth/plans", "GET /v1/growth/plans/a%20b", "POST /v1/growth/plans", "PUT /v1/growth/plans/p1", "DELETE /v1/growth/plans/p1",
      "GET /v1/growth/plans/profit-guard", "GET /v1/growth/plans/p1/forecast", "POST /v1/growth/plans/p1/start",
    ]);
    expect(h.calls[5]!.params).toEqual({ currency: "INR" });
    expect(h.calls[7]!.headers).toHaveProperty("Idempotency-Key");
  });
  it("sends the sentence's quote as x-peaks-quote with one key per click, and no quote header without one", async () => {
    await planApi.words({ text: "keep it small", currency: "INR" }, "tok");
    await planApi.words({ text: "keep it small", currency: "INR" });
    expect(h.calls[0]!.headers).toMatchObject({ "x-peaks-quote": "tok", "Idempotency-Key": "click-1" });
    expect(h.calls[1]!.headers).not.toHaveProperty("x-peaks-quote");
  });
  it("reads the question back from an unclear sentence, and nothing from other errors", () => {
    expect(planUnclearQuestion(new ApiError("PLAN_UNCLEAR", "Which products?", 422, undefined, { question: "Which products?", charged: false }))).toBe("Which products?");
    expect(planUnclearQuestion(new ApiError("PLAN_UNCLEAR", "fallback", 422))).toBe("fallback");
    expect(planUnclearQuestion(new ApiError("OTHER", "x", 500))).toBeUndefined();
    expect(planUnclearQuestion(new Error("x"))).toBeUndefined();
  });
});
