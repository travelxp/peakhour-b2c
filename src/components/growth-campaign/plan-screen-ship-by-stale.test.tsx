// @vitest-environment jsdom
// Round 8 (A8): the delivery cut-off line is marked stale whenever the facts read is a kept previous answer or is still loading.
import * as React from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { draftPlan } = await import("@/lib/api/campaign-plan");
const h = vi.hoisted(() => ({
  plan: undefined as unknown,
  pre: { data: undefined as unknown, isPending: false, isError: false, isFetching: false, refetch: () => undefined },
  sent: [] as Array<{ channelSettings?: unknown }>,
  facts: { data: undefined as unknown, isPending: false, isError: false, isFetching: false, isPlaceholderData: false, refetch: () => {} },
  budgetProps: [] as Array<{ shipByStale?: boolean }>,
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, replace: () => {} }), useSearchParams: () => new URLSearchParams("draft=p1") }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" }, org: { _id: "o1", currency: "INR" }, orgs: [{ _id: "o1", role: "owner" }] }) }));
vi.mock("@/hooks/use-can-spend", () => ({ useCanSpend: () => true }));
vi.mock("./use-plan-context", () => ({ usePlanContext: () => ({ connections: { meta: "connected" }, connectionsLoading: false, connectionsError: false, refetchConnections: () => undefined, currency: "INR", money: (n: number) => `Rs ${n}` }) }));
vi.mock("./use-plan-drafts", () => ({
  usePlan: () => ({ isPending: false, isError: false, data: h.plan }),
  usePlanForecast: () => ({ data: undefined, isPending: true, isError: false }),
  usePlanCover: () => ({ data: undefined, isPending: false, isError: false, refetch: () => {} }),
  usePlanFacts: () => h.facts,
  usePlanPreflight: () => h.pre,
  useProfitGuard: () => ({ data: undefined, isPending: true, isError: false, refetch: () => undefined }),
  useSavePlan: () => ({ mutateAsync: async (p: { channelSettings?: unknown }) => { h.sent.push(p); return p; } }),
  useStartPlan: () => ({ isPending: false, mutateAsync: async () => ({}) }),
}));
vi.mock("./plan-words", () => ({ PlanWords: () => null }));
vi.mock("./channel-settings-panel", () => ({ ChannelSettingsPanel: ({ plan, onSetting }: { plan: { channelSettings?: unknown }; onSetting: (c: string, k: string, v: unknown) => void }) => (<><pre data-testid="cs">{JSON.stringify(plan.channelSettings ?? {})}</pre><button type="button" data-testid="set-age-min" onClick={() => onSetting("meta", "age_min", 30)}>age</button></>) }));
vi.mock("./plan-sections", async (orig) => ({
  ...(await orig<typeof import("./plan-sections")>()),
  AdsCard: () => null, GoalCard: () => null, LandCard: () => null, MeasuredCard: () => null, OfferCard: () => null, WhereCard: () => null, WhoCard: () => null,
  BudgetCard: (p: { shipByStale?: boolean }) => { h.budgetProps.push(p); return null; },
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



const plan = () => ({ ...draftPlan({ goal: "orders", text: "Sell hampers", budget: 30000 }, { id: "p1", now: new Date("2026-12-05T00:00:00Z"), currency: "INR", connections: { meta: "connected" } }), updatedAt: "2026-12-05T01:00:00Z" });

describe("the cut-off line is stale while the facts read is not this plan's own answer", () => {
  const stale = async (over: Record<string, boolean>) => {
    h.plan = plan();
    h.facts = { ...h.facts, isFetching: false, isPlaceholderData: false, ...over };
    h.budgetProps.length = 0;
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => { root!.render(<PlanScreen />); });
    return h.budgetProps.at(-1)?.shipByStale;
  };
  it("★a settled read is not stale; a kept previous answer or a read still running is", async () => {
    expect(await stale({})).toBe(false);
  });
  it("★a kept previous answer is stale", async () => {
    expect(await stale({ isPlaceholderData: true })).toBe(true);
  });
  it("★a read still running is stale", async () => {
    expect(await stale({ isFetching: true })).toBe(true);
  });
});
