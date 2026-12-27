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
  PLAN_API_GAPS, PLAN_GOALS, activeApps, activeChannels, applyWords, channelBudget, channelStateWord, connectedChannels, dailySpend, draftPlan, focusChannelFrom, forecastReason, planApi, planDays, planName, planToBody,
  completeOffer, offerGap, preflightBlocksStart, planUnclearQuestion, preflight, preflightSummary, profitGuardReason, sharePercents, splitBudget, startHeadline, startSummary, toggleApp, withFocusChannel,
} = await import("./campaign-plan");
type CampaignPlan = import("./campaign-plan").CampaignPlan;
type ConnectionMap = import("./campaign-plan").ConnectionMap;
type PreflightAnswer = import("./campaign-plan").PreflightAnswer;

const NOW = new Date("2026-12-05T09:00:00Z");
const ALL: ConnectionMap = { meta: "connected", google: "connected", linkedin: "connected", x: "connected" };
function plan(over: Partial<Parameters<typeof draftPlan>[0]> = {}, conns: ConnectionMap = ALL): CampaignPlan {
  return draftPlan({ goal: "leads", text: "Sell hampers to companies", budget: 30000, ...over }, { id: "p1", now: NOW, currency: "INR", connections: conns, endDate: "2026-12-20" });
}
const money = (n: number) => `₹${n}`;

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
  it("TikTok is a normal app: off and 'Not connected yet' until connected, then switchable", () => {
    expect(plan().apps.tiktok).toEqual({ on: false, note: "Not connected yet" });
    expect(toggleApp(plan(), "tiktok", true).apps.tiktok.on).toBe(true);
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

describe("preflight (the api's checks, as the page shows them)", () => {
  const answer = (checks: PreflightAnswer["checks"]): PreflightAnswer => ({ checks, summary: { clear: 0, total: checks.length, blocking: 0 }, asOf: "2026-12-05T09:00:00Z" });
  it("maps every check to the page's shape and keeps the detail", () => {
    const out = preflight(answer([
      { id: "limit", state: "fail", text: "Above your monthly limit", detail: "Lower the budget.", channel: "meta", code: "OVER_LIMIT" },
      { id: "stock", state: "unknown", text: "Stock: not checked yet" },
    ]));
    expect(out).toEqual([
      { id: "limit", state: "fail", text: "Above your monthly limit", detail: "Lower the budget." },
      { id: "stock", state: "unknown", text: "Stock: not checked yet" },
    ]);
  });
  it("never turns a check it cannot read into a pass", () => {
    const out = preflight(answer([{ id: "x", state: "surprise" as never, text: "A new kind of check" }]));
    expect(out[0]!.state).toBe("unknown");
    expect(preflightSummary(out).clear).toBe(0);
  });
  it("shows no checks before the api has answered", () => {
    expect(preflight(undefined)).toEqual([]);
  });
  it("counts what is clear and what blocks", () => {
    const s = preflightSummary(preflight(answer([{ id: "a", state: "ok", text: "A" }, { id: "b", state: "fail", text: "B" }, { id: "c", state: "warn", text: "C" }, { id: "d", state: "unknown", text: "D" }])));
    expect(s).toEqual({ clear: 1, total: 4, blocking: 1 });
  });
});

describe("starting", () => {
  it("states daily and total spend and where", () => {
    const text = startSummary(plan(), money, (k) => k);
    expect(text).toContain("about ₹1875 a day");
    expect(text).toContain("never more than ₹30000 in all");
    expect(text).toContain("instagram");
  });
  it("has no api gaps left: every plan block has an endpoint", () => {
    expect(Object.keys(PLAN_API_GAPS)).toEqual([]);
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
  it("takes a goal, name, offer and dates, and the apps named", () => {
    const next = applyWords(plan(), { goal: "orders", name: "Hampers", offer: "Free delivery", startDate: "2026-12-10", endDate: "2026-12-24", appsOn: ["tiktok", "x"] });
    expect(next).toMatchObject({ name: "Hampers", startDate: "2026-12-10", endDate: "2026-12-24" });
    expect(next.brief).toMatchObject({ goal: "orders", offer: "Free delivery" });
    expect(next.apps.tiktok.on).toBe(true);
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
    for (const r of ["no_store", "no_orders", "no_costs", "fees_exceed_margin", undefined] as const) expect(profitGuardReason(r)).not.toMatch(/\d/);
    // ★the fee eating the margin is not "no cost recorded"
    expect(profitGuardReason("fees_exceed_margin")).toMatch(/payment fees/);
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
  it("★RG-G-06 sends the stock guard's days only when one is set, so a save does not erase one Ask set", () => {
    expect(planToBody(plan())).not.toHaveProperty("stockGuardDays");
    expect(planToBody({ ...plan(), stockGuardDays: 7 }).stockGuardDays).toBe(7);
  });
  it("★RG-G-10 says the LinkedIn objective Start sends: the api's LINKEDIN_OBJECTIVE (orders and win-back are website traffic)", () => {
    // Mirror of api `adapters/ads/plan-start/common.ts` LINKEDIN_OBJECTIVE, in the words of the LinkedIn Objective row's options.
    const WORDS: Record<string, string> = { website_traffic: "Website visits", lead_generation: "Lead generation", brand_awareness: "Brand awareness", engagement: "Engagement" };
    const SENT: Record<string, string> = { orders: "website_traffic", leads: "lead_generation", win_back: "website_traffic", visits: "website_traffic", awareness: "brand_awareness", boost_post: "engagement" };
    for (const [goal, sent] of Object.entries(SENT)) expect(PLAN_GOALS.find((g) => g.key === goal)!.objectives.linkedin).toBe(WORDS[sent]);
  });
  it("sends a LinkedIn post only when one is set, and drops an empty offer", () => {
    expect(planToBody(plan())).not.toHaveProperty("boostPostUrn");
    expect(planToBody({ ...plan(), boostPostUrn: " urn:li:share:123 " }).boostPostUrn).toBe("urn:li:share:123");
    expect(planToBody({ ...plan(), brief: { ...plan().brief, offer: "  " } }).brief).not.toHaveProperty("offer");
  });
  it("saves typed settings, products, offer and holdout region, and never the retired overrides", () => {
    const p: CampaignPlan = { ...plan(), channelSettings: { meta: { age_min: 25 } }, productIds: ["sku1"], holdout: true, offer: { kind: "percent", value: 10 }, holdoutRegion: { country: "IN", regionKey: "kl", label: "Kerala" } };
    const body = planToBody(p);
    expect(body).not.toHaveProperty("overrides");
    expect(body.channelSettings).toEqual({ meta: { age_min: 25 } });
    expect(body.productIds).toEqual(["sku1"]);
    expect(body.offer).toEqual({ kind: "percent", value: 10 });
    // ★RG-G-01 the page never sends a typed region: Start picks the business's own running holdout.
    expect(body).not.toHaveProperty("holdoutRegion");
    expect(planToBody(plan())).not.toHaveProperty("offer");
    expect(planToBody(plan())).not.toHaveProperty("holdoutRegion");
    expect(draftPlan({ goal: "orders", text: "" }, { id: "n", now: NOW, currency: "INR", connections: ALL })).not.toHaveProperty("overrides");
  });
  it("★FUP: the PUT carries the stamp the page loaded, and an edit never moves it", async () => {
    const p = { ...plan(), updatedAt: "2026-12-05T01:00:00Z" };
    await planApi.update(p);
    const call = h.calls.find((c) => c.method === "PUT")!;
    expect((call.body as { updatedAt?: string }).updatedAt).toBe("2026-12-05T01:00:00Z");
    expect(toggleApp(p, "linkedin", false).updatedAt).toBe(p.updatedAt);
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
    await planApi.settingsSpec();
    await planApi.preflight("p 1");
    await planApi.start("p1");
    expect(h.calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      "GET /v1/growth/plans", "GET /v1/growth/plans/a%20b", "POST /v1/growth/plans", "PUT /v1/growth/plans/p1", "DELETE /v1/growth/plans/p1",
      "GET /v1/growth/plans/profit-guard", "GET /v1/growth/plans/p1/forecast", "GET /v1/growth/plans/settings-spec", "GET /v1/growth/plans/p%201/preflight", "POST /v1/growth/plans/p1/start",
    ]);
    expect(h.calls[5]!.params).toEqual({ currency: "INR" });
    expect(h.calls[9]!.headers).toHaveProperty("Idempotency-Key");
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

describe("Start waits for the pre-flight", () => {
  it("blocks while the answer is pending, errored or being asked again, and only then lets go", () => {
    expect(preflightBlocksStart({ isPending: true, isError: false, isFetching: true })).toBe(true);
    expect(preflightBlocksStart({ isPending: false, isError: true, isFetching: false })).toBe(true);
    expect(preflightBlocksStart({ isPending: false, isError: false, isFetching: true })).toBe(true);
    expect(preflightBlocksStart({ isPending: false, isError: false, isFetching: false })).toBe(false);
  });
});

describe("an offer is sent only when it is complete", () => {
  it("says what is missing", () => {
    expect(offerGap(undefined)).toBeUndefined();
    expect(offerGap({ kind: "none" })).toBeUndefined();
    expect(offerGap({ kind: "percent" })).toBe("Add the amount");
    expect(offerGap({ kind: "amount", value: 0 })).toBe("Add the amount");
    expect(offerGap({ kind: "percent", value: 95 })).toBe("A percent offer is at most 90");
    expect(offerGap({ kind: "free_delivery_over" })).toBe("Add the order total");
    expect(offerGap({ kind: "percent", value: 10 })).toBeUndefined();
    expect(offerGap({ kind: "percent", value: 0 })).toBe("Add the amount");
    expect(offerGap({ kind: "percent", value: 90 })).toBeUndefined();
    expect(offerGap({ kind: "percent", value: 90.5 })).toBe("A percent offer is at most 90");
    expect(offerGap({ kind: "amount", value: 0.5 })).toBeUndefined();
    expect(offerGap({ kind: "amount", value: Number.NaN })).toBe("Add the amount");
    expect(offerGap({ kind: "free_delivery_over", threshold: 0 })).toBe("Add the order total");
    expect(offerGap({ kind: "free_delivery_over", threshold: 499.5 })).toBeUndefined();
    expect(offerGap({ kind: "free_delivery_over", threshold: 999 })).toBeUndefined();
  });
  it("completeOffer drops a half-filled offer and a none", () => {
    expect(completeOffer({ kind: "percent" })).toBeUndefined();
    expect(completeOffer({ kind: "none" })).toBeUndefined();
    expect(completeOffer({ kind: "amount", value: 100 })).toEqual({ kind: "amount", value: 100 });
  });
  it("planToBody leaves a half-filled offer out and keeps a complete one", () => {
    expect("offer" in planToBody({ ...plan(), offer: { kind: "percent" } })).toBe(false);
    expect(planToBody({ ...plan(), offer: { kind: "percent", value: 15 } }).offer).toEqual({ kind: "percent", value: 15 });
  });
  it("★RG-G-01 planToBody never sends a held-out region: Start uses the business's own holdout", () => {
    const r = { country: "IN", regionKey: "thrissur", label: "Thrissur" };
    expect("holdoutRegion" in planToBody({ ...plan(), holdout: true, holdoutRegion: r })).toBe(false);
  });
});

describe("RV boost: a post goes with the Boost a post goal alone", () => {
  const base = plan({ goal: "boost_post" });
  const withPost = (goal: "boost_post" | "orders") => ({ ...base, brief: { ...base.brief, goal }, channelSettings: { meta: { boost_post: { id: "555_777" }, age_min: 30 } } }) as never;
  it("withoutStrandedBoostPost drops the post under any other goal, keeps the other settings, and leaves Boost a post alone", async () => {
    const { withoutStrandedBoostPost } = await import("./campaign-plan");
    const p = withPost("boost_post");
    expect(withoutStrandedBoostPost(p)).toBe(p);
    expect(withoutStrandedBoostPost(withPost("orders")).channelSettings).toEqual({ meta: { age_min: 30 } });
  });
  it("a sentence that changes the goal drops it too", () => {
    expect(applyWords(withPost("boost_post"), { goal: "orders" } as never).channelSettings.meta).toEqual({ age_min: 30 });
    expect(applyWords(withPost("boost_post"), { budget: 100 } as never).channelSettings.meta).toEqual({ boost_post: { id: "555_777" }, age_min: 30 });
  });
});
