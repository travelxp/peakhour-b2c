// @vitest-environment jsdom
// RG-P-13: a weekly draft's own basis, as the api sends it in the plan payload, reaches the card on the plan page.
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
  useSavePlan: () => ({ mutateAsync: async (p: { channelSettings?: unknown }) => { h.sent.push(p); return p; } }),
  useStartPlan: () => ({ isPending: false, mutateAsync: async () => ({}) }),
}));
vi.mock("./plan-words", () => ({ PlanWords: () => null }));
vi.mock("./channel-settings-panel", () => ({ ChannelSettingsPanel: ({ plan, onSetting }: { plan: { channelSettings?: unknown }; onSetting: (c: string, k: string, v: unknown) => void }) => (<><pre data-testid="cs">{JSON.stringify(plan.channelSettings ?? {})}</pre><button type="button" data-testid="set-age-min" onClick={() => onSetting("meta", "age_min", 30)}>age</button></>) }));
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



const withBasis = (basis: unknown) => ({ ...draftPlan({ goal: "leads", text: "Sell hampers", budget: 30000 }, { id: "p1", now: new Date("2026-12-05T00:00:00Z"), currency: "INR", connections: { meta: "connected" } }), updatedAt: "2026-12-05T01:00:00Z", draftedBy: { week: "2026-W49", suggestion: "best_seller", ...(basis ? { basis } : {}) } });

describe("the plan page shows a weekly draft's saved basis", () => {
  it("★a plan payload with draftedBy.basis shows the split and the gaps, with nothing stored in this tab", async () => {
    h.plan = withBasis({ split: "Split by cost per result.", budget: "About 14 days of spend.", gaps: ["Google results"] });
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => { root!.render(<PlanScreen />); });
    const text = document.body.textContent ?? "";
    expect(text).toContain("How this draft was worked out");
    expect(text).toContain("Split by cost per result.");
    expect(text).toContain("About 14 days of spend.");
    expect(text).toContain("Not read: Google results");
  });
  it("a weekly draft with no saved basis says only that Peakhour drafted it", async () => {
    h.plan = withBasis(undefined);
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => { root!.render(<PlanScreen />); });
    const text = document.body.textContent ?? "";
    expect(text).toContain("Peakhour drafted this plan from your store's data");
    expect(text).not.toContain("Split by cost per result.");
  });
});
