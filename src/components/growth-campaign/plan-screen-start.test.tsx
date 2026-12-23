// @vitest-environment jsdom
import * as React from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { draftPlan } = await import("@/lib/api/campaign-plan");
const h = vi.hoisted(() => ({
  plan: undefined as unknown,
  pre: { data: undefined as unknown, isPending: false, isError: false, isFetching: false, refetch: () => undefined },
  saveGate: undefined as undefined | { resolve: (v: unknown) => void },
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, replace: () => {} }), useSearchParams: () => new URLSearchParams("draft=p1") }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" }, org: { _id: "o1", currency: "INR" }, orgs: [{ _id: "o1", role: "owner" }] }) }));
vi.mock("@/hooks/use-can-spend", () => ({ useCanSpend: () => true }));
vi.mock("./use-plan-context", () => ({ usePlanContext: () => ({ connections: { meta: "connected" }, connectionsLoading: false, connectionsError: false, refetchConnections: () => undefined, currency: "INR", money: (n: number) => `Rs ${n}` }) }));
vi.mock("./use-plan-drafts", () => ({
  usePlan: () => ({ isPending: false, isError: false, data: h.plan }),
  usePlanForecast: () => ({ data: undefined, isPending: true, isError: false }),
  usePlanCover: () => ({ data: undefined, isPending: false, isError: false, refetch: () => {} }),
  usePlanFacts: () => ({ data: undefined, isPending: false, isError: false, refetch: () => {} }),
  usePlanPreflight: () => h.pre,
  useProfitGuard: () => ({ data: undefined, isPending: true, isError: false, refetch: () => undefined }),
  useSavePlan: () => ({ mutateAsync: (p: unknown) => new Promise((resolve) => { h.saveGate = { resolve: () => resolve(p) }; }) }),
  useStartPlan: () => ({ isPending: false, mutateAsync: async () => ({}) }),
}));
vi.mock("./plan-words", () => ({ PlanWords: () => null }));
vi.mock("./channel-settings-panel", () => ({ ChannelSettingsPanel: () => null }));
vi.mock("./plan-sections", async (orig) => ({
  ...(await orig<typeof import("./plan-sections")>()),
  AdsCard: () => null, GoalCard: () => null, LandCard: () => null, MeasuredCard: () => null, OfferCard: () => null, WhereCard: () => null, WhoCard: () => null,
  BudgetCard: ({ update }: { update: (p: { budget: number }) => void }) => <button type="button" data-testid="edit" onClick={() => update({ budget: 777 })}>edit</button>,
}));
vi.mock("./plan-rail", async (orig) => ({ ...(await orig<typeof import("./plan-rail")>()), ForecastCard: () => null }));

const { PlanScreen } = await import("./plan-screen");

beforeAll(() => {
  HTMLElement.prototype.showPopover ??= function () {};
  HTMLElement.prototype.hidePopover ??= function () {};
  Element.prototype.getAnimations ??= () => [];
});

let root: Root | undefined;
afterEach(() => { vi.useRealTimers(); act(() => root?.unmount()); document.body.replaceChildren(); root = undefined; });

const startButton = () => [...document.querySelectorAll("button")].find((b) => b.textContent === "Start campaign") as HTMLButtonElement;

describe("Start over a stale pre-flight", () => {
  it("stays disabled from the edit until the save and the pre-flight have both settled", async () => {
    h.plan = draftPlan({ goal: "leads", text: "Sell hampers", budget: 30000 }, { id: "p1", now: new Date("2026-12-05T00:00:00Z"), currency: "INR", connections: { meta: "connected", google: "absent", linkedin: "absent", x: "absent" }, endDate: "2026-12-20" });
    h.pre = { data: { checks: [{ id: "limit", state: "ok", text: "Inside your monthly limit" }] }, isPending: false, isError: false, isFetching: false, refetch: () => undefined };
    vi.useFakeTimers();
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    const render = () => act(async () => { root!.render(<PlanScreen />); });
    await render();
    expect(startButton().disabled).toBe(false);

    await act(async () => { (document.querySelector("[data-testid=edit]") as HTMLElement).click(); });
    expect(startButton().disabled).toBe(true); // an edit is waiting to save
    await act(async () => { await vi.advanceTimersByTimeAsync(900); });
    expect(h.saveGate).toBeDefined();
    expect(startButton().disabled).toBe(true); // saving

    h.pre = { ...h.pre, isFetching: true }; // the pre-flight is asked again for the saved plan
    await act(async () => { h.saveGate!.resolve(undefined); });
    await render();
    expect(startButton().disabled).toBe(true);

    h.pre = { ...h.pre, isFetching: false };
    await render();
    expect(startButton().disabled).toBe(false);
  });
});

describe("round 7: a start that is still running locks the plan", () => {
  it("★a plan whose record says in_progress (status starting) opens the started view, never the editor", async () => {
    h.plan = { ...draftPlan({ goal: "leads", text: "Sell hampers", budget: 30000 }, { id: "p1", now: new Date("2026-12-05T00:00:00Z"), currency: "INR", connections: { meta: "connected", google: "absent", linkedin: "absent", x: "absent", tiktok: "absent" } as never }), status: "starting", start: { at: new Date().toISOString(), outcome: "in_progress", channels: [] } };
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => { root!.render(<PlanScreen />); });
    expect(startButton()).toBeUndefined();
    expect(document.querySelector("[data-testid=edit]")).toBeNull();
    expect(host.textContent).toContain("See what was created");
  });
  it("★round 9 (B9): a Start past the server's deadline STILL locks the plan (read-only) until the api finalises it, and says it is taking longer", async () => {
    h.plan = { ...draftPlan({ goal: "leads", text: "Sell hampers", budget: 30000 }, { id: "p1", now: new Date("2026-12-05T00:00:00Z"), currency: "INR", connections: { meta: "connected", google: "absent", linkedin: "absent", x: "absent", tiktok: "absent" } as never }), status: "starting", start: { at: new Date(Date.now() - 20 * 60_000).toISOString(), outcome: "in_progress", channels: [] } };
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => { root!.render(<PlanScreen />); });
    expect(host.textContent).toContain("See what was created");
    expect(host.textContent).toContain("Taking longer than usual");
    expect(document.querySelector("[data-testid=edit]")).toBeNull();
  });
});
