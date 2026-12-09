import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, replace: () => {} }), usePathname: () => "/x", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" }, org: { _id: "o1", currency: "INR" }, orgs: [{ _id: "o1", role: "owner" }] }) }));

const { ApiError } = await import("@/lib/api");
const { GoalCard, LINKEDIN_POST } = await import("./plan-sections");
const { draftErrorLine, WORDS_MIN } = await import("./new-campaign-screen");
const { wordsErrorLine } = await import("./plan-words");
const { startErrorLine, forecastFingerprint } = await import("./plan-screen");
const { startedPill } = await import("./started-screen");
const { draftPlan } = await import("@/lib/api/campaign-plan");

const plan = draftPlan({ goal: "orders", text: "Sell hampers", budget: 10000 }, { id: "p", now: new Date("2026-12-05T00:00:00Z"), currency: "INR", connections: { meta: "connected", google: "connected", linkedin: "connected", x: "absent" }, endDate: "2026-12-20" });
const money = (n: number) => `Rs ${n}`;
const guard = (over: Partial<{ data: unknown; isPending: boolean; isError: boolean }>) => ({ data: undefined, isPending: false, isError: false, refetch: () => {}, ...over }) as never;
const html = (g: unknown) => renderToStaticMarkup(<GoalCard plan={plan} update={() => {}} guard={g as never} money={money} />);

describe("the most you will pay per order", () => {
  it("shows the api's limit and what it rests on", () => {
    const h = html(guard({ data: { limitPerOrder: 412.5, currency: "INR", basis: { windowDays: 30, orders: 80, revenue: 100000, margin: 33000, uncostedShare: 0.2 } } }));
    expect(h).toContain("Rs 412.5");
    expect(h).toContain("from 80 orders");
    expect(h).toContain("20% of those sales had no product cost recorded");
  });
  it("is Not available yet, with the reason and no number, when the api has none", () => {
    for (const reason of ["no_store", "no_orders", "no_costs"]) {
      const h = html(guard({ data: { limitPerOrder: null, currency: "INR", reason } }));
      expect(h).toContain("Not available yet");
      expect(h).not.toContain("Rs ");
    }
  });
  it("says it is loading, and says when it could not be read", () => {
    expect(html(guard({ isPending: true }))).toContain("Working out the most you can pay per order");
    expect(html(guard({ isError: true }))).toContain("the most you will pay per order");
  });
});

describe("sentences for what went wrong", () => {
  it("a draft says it charged nothing, or where to look when it might have", () => {
    for (const code of ["CREDITS_EXHAUSTED", "PRICE_UNAVAILABLE", "QUOTE_NOT_HONOURED", "PLAN_WORDS_NOT_RELEASED", "VALIDATION_ERROR"]) expect(draftErrorLine(new ApiError(code, "x", 400))).toMatch(/not charged|nothing was charged/i);
    expect(draftErrorLine(new ApiError("TOO_MANY_PLANS", "You have 20 plans waiting.", 409))).toBe("You have 20 plans waiting.");
    expect(draftErrorLine(new Error("boom"))).toContain("Peaks page");
  });
  it("a sentence change says the same", () => {
    for (const code of ["CREDITS_EXHAUSTED", "PRICE_UNAVAILABLE", "QUOTE_NOT_HONOURED", "PLAN_WORDS_NOT_RELEASED", "VALIDATION_ERROR"]) expect(wordsErrorLine(new ApiError(code, "x", 400))).toMatch(/not charged|nothing was charged/i);
    expect(wordsErrorLine(new ApiError("FORBIDDEN", "x", 403))).toContain("editor");
  });
  it("Start's refusal leads with the api's own words and says nothing was spent", () => {
    expect(startErrorLine(new ApiError("FORBIDDEN", "x", 403))).toContain("owner or an admin");
    expect(startErrorLine(new ApiError("PLAN_CHANGED", "x", 409), ["the dates"])).toBe("Fix the dates first, then start again. Nothing was created or spent."); // a held merge says what to fix, not PLAN_CHANGED
    expect(startErrorLine(new ApiError("PLAN_NOT_STARTABLE", "This plan has already been started.", 409))).toContain("already been started");
    expect(startErrorLine(new ApiError("NEEDS_CHANNEL", "Turn on at least one channel before starting.", 422))).toBe("Turn on at least one channel before starting. Nothing was created or spent.");
    expect(startErrorLine(new ApiError("START_FAILED", "x", 500))).toContain("Check Campaigns");
  });
});

describe("small rules", () => {
  it("a sentence under three characters is drafted from the goal alone", () => {
    expect(WORDS_MIN).toBe(3);
  });
  it("the forecast is asked again only when budget, currency or the apps on change", () => {
    const a = forecastFingerprint(plan);
    expect(forecastFingerprint({ ...plan, name: "Other" } as never)).toBe(a);
    expect(forecastFingerprint({ ...plan, budget: plan.budget + 1 })).not.toBe(a);
    expect(forecastFingerprint({ ...plan, apps: { ...plan.apps, linkedin: { on: !plan.apps.linkedin.on } } })).not.toBe(a);
  });
  it("accepts a LinkedIn post id the api accepts, and nothing else", () => {
    expect(LINKEDIN_POST.test("urn:li:share:123")).toBe(true);
    expect(LINKEDIN_POST.test("urn:li:ugcPost:99")).toBe(true);
    expect(LINKEDIN_POST.test("https://linkedin.com/posts/x")).toBe(false);
    expect(LINKEDIN_POST.test("urn:li:share:12a")).toBe(false);
  });
  it("words the whole plan's start in one pill", () => {
    expect(startedPill({ status: "started" })).toEqual({ word: "Started", tone: "ok" });
    expect(startedPill({ status: "start_failed", start: { at: "x", outcome: "rolled_back", channels: [] } }).word).toBe("Rolled back");
    expect(startedPill({ status: "start_failed" }).word).toBe("Not started");
    expect(startedPill({ status: "draft" }).word).toBe("Not started");
  });
});
