import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ calls: [] as Array<{ method: string; path: string; body?: unknown; params?: Record<string, string> }> }));
vi.mock("@/lib/api", () => ({
  ApiError: class extends Error {},
  newActionKey: () => ({}),
  api: {
    get: async (path: string, params?: Record<string, string>) => { h.calls.push({ method: "GET", path, params }); return {}; },
    post: async (path: string, body?: unknown) => { h.calls.push({ method: "POST", path, body }); return {}; },
    put: async () => ({}), delete: async () => ({}),
  },
}));

const { channelSharesFor, sharePercents, splitBudget, planApi, planToBody, draftPlan } = await import("./campaign-plan");
type PlanAppKey = import("./campaign-plan").PlanAppKey;

const ON: PlanAppKey[] = ["instagram", "facebook", "linkedin"];
const sum = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0);

describe("channel shares from cost per result", () => {
  it("counts only when the keys are exactly the channels that are on and the percents total 100", () => {
    expect(channelSharesFor({ meta: 70, linkedin: 30 }, ON)).toEqual({ meta: 70, linkedin: 30 });
    expect(channelSharesFor({ meta: 70, linkedin: 20 }, ON)).toBeNull();
    expect(channelSharesFor({ meta: 100 }, ON)).toBeNull();
    expect(channelSharesFor({ meta: 50, linkedin: 25, google: 25 }, ON)).toBeNull();
    expect(channelSharesFor(undefined, ON)).toBeNull();
  });
  it("splits the budget by the shares, to the cent, and by the fixed weights when the shares are stale", () => {
    for (const total of [30000, 1, 7, 99999]) {
      expect(sum(splitBudget(total, ON, { meta: 70, linkedin: 30 }))).toBe(total);
      expect(sum(sharePercents(total, ON, { meta: 70, linkedin: 30 }))).toBe(100);
    }
    const shared = splitBudget(10000, ON, { meta: 80, linkedin: 20 });
    expect(shared.linkedin).toBe(2000);
    expect(splitBudget(10000, ON, { meta: 80 })).toEqual(splitBudget(10000, ON));
  });
});

describe("the draft calls", () => {
  beforeEach(() => { h.calls.length = 0; });
  it("drafts through POST /v1/growth/plans/draft and reads suggestions from GET /v1/growth/plans/suggestions", async () => {
    await planApi.draft({ goal: "orders", text: "", currency: "INR", today: "2026-12-07" });
    await planApi.suggestions("INR", "2026-12-07");
    expect(h.calls[0]).toMatchObject({ method: "POST", body: { goal: "orders", currency: "INR" } });
    expect(h.calls[0]!.path).toMatch(/\/plans\/draft$/);
    expect(h.calls[1]).toMatchObject({ method: "GET", params: { currency: "INR", today: "2026-12-07" } });
    expect(h.calls[1]!.path).toMatch(/\/plans\/suggestions$/);
  });
  it("sends the shares when saving and never sends who drafted the plan", () => {
    const plan = { ...draftPlan({ goal: "orders", text: "x", budget: 100 }, { id: "p", now: new Date("2026-12-07T00:00:00Z"), currency: "INR", connections: { meta: "connected", google: "absent", linkedin: "absent", x: "absent" } }), channelShares: { meta: 100 }, draftedBy: { week: "2026-W50", suggestion: "occasion:christmas" } };
    const body = planToBody(plan) as Record<string, unknown>;
    expect(body.channelShares).toEqual({ meta: 100 });
    expect(body).not.toHaveProperty("draftedBy");
  });
  it("\u2605a save sends the boolean the plan has: true stays true, false stays false, and a plan with NO value sends none (the api's default, on, stands)", () => {
    const base = draftPlan({ goal: "orders", text: "x", budget: 100 }, { id: "p", now: new Date("2026-12-07T00:00:00Z"), currency: "INR", connections: { meta: "connected", google: "absent", linkedin: "absent", x: "absent" } });
    expect((planToBody({ ...base, excludeRecentBuyers: true }) as Record<string, unknown>).excludeRecentBuyers).toBe(true);
    expect((planToBody({ ...base, excludeRecentBuyers: false }) as Record<string, unknown>).excludeRecentBuyers).toBe(false);
    expect(planToBody({ ...base, excludeRecentBuyers: undefined })).not.toHaveProperty("excludeRecentBuyers");
    // ★an api-shaped draft that lacks the field (an older api) is not switched OFF by the first save
    const { excludeRecentBuyers: _gone, ...apiShaped } = base;
    expect(planToBody(apiShaped as never)).not.toHaveProperty("excludeRecentBuyers");
    expect(base.excludeRecentBuyers).toBe(true);
  });
});
