// @vitest-environment jsdom
// K11: Ask saves one setting while the plan page is open. The page takes it, so its next autosave does not erase it.
import * as React from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { draftPlan } = await import("@/lib/api/campaign-plan");
const h = vi.hoisted(() => ({
  plan: undefined as unknown,
  pre: { data: undefined as unknown, isPending: false, isError: false, isFetching: false, refetch: () => undefined },
  sent: [] as Array<{ channelSettings?: unknown; updatedAt?: string }>,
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


const cs = () => JSON.parse(document.querySelector("[data-testid=cs]")!.textContent!) as Record<string, Record<string, unknown>>;
const base = () => draftPlan({ goal: "leads", text: "Sell hampers", budget: 30000 }, { id: "p1", now: new Date("2026-12-05T00:00:00Z"), currency: "INR", connections: { meta: "connected", google: "absent", linkedin: "absent", x: "absent" } as never });

describe("the plan page after Ask saved a setting", () => {
  it("an untouched page adopts the fresh plan, so its next autosave keeps the setting Ask saved", async () => {
    h.sent = [];
    h.plan = { ...base(), updatedAt: "2026-12-05T01:00:00Z", channelSettings: {} };
    vi.useFakeTimers();
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    const render = () => act(async () => { root!.render(<PlanScreen />); });
    await render();
    expect(cs()).toEqual({});
    h.plan = { ...(h.plan as object), updatedAt: "2026-12-05T01:05:00Z", channelSettings: { meta: { age_max: 55 } } }; // Ask's PATCH, then the query read again
    await render();
    expect(cs()).toEqual({ meta: { age_max: 55 } });
    await act(async () => { (document.querySelector("[data-testid=edit]") as HTMLElement).click(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(900); });
    expect(h.sent).toHaveLength(1);
    expect(h.sent[0]!.channelSettings).toEqual({ meta: { age_max: 55 } });
  });

  it("★FUP: an untouched page adopts a refetched copy only if it is NEWER, never an older one", async () => {
    h.sent = [];
    h.plan = { ...base(), updatedAt: "2026-12-05T01:05:00Z", channelSettings: { meta: { age_max: 55 } } };
    vi.useFakeTimers();
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    const render = () => act(async () => { root!.render(<PlanScreen />); });
    await render();
    h.plan = { ...(h.plan as object), updatedAt: "2026-12-05T01:00:00Z", channelSettings: {} }; // a slow, older read arrives late
    await render();
    expect(cs()).toEqual({ meta: { age_max: 55 } });
    h.plan = { ...(h.plan as object), updatedAt: "2026-12-05T01:09:00Z", channelSettings: { meta: { age_max: 60 } } };
    await render();
    expect(cs()).toEqual({ meta: { age_max: 60 } });
  });

  it("★FUP: a page with an unsaved edit does NOT adopt the refetched plan or its stamp: its save goes out with the stamp it loaded, and the api's 409 decides", async () => {
    h.sent = [];
    h.plan = { ...base(), updatedAt: "2026-12-05T01:00:00Z", channelSettings: {} };
    vi.useFakeTimers();
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    const render = () => act(async () => { root!.render(<PlanScreen />); });
    await render();
    await act(async () => { (document.querySelector("[data-testid=set-age-min]") as HTMLElement).click(); }); // the person's own edit, not saved yet
    h.plan = { ...(h.plan as object), updatedAt: "2026-12-05T01:05:00Z", channelSettings: { meta: { age_max: 55 } } }; // a focus refetch brings another tab's save
    await render();
    expect(cs()).toEqual({ meta: { age_min: 30 } }); // not merged behind the person's back
    await act(async () => { await vi.advanceTimersByTimeAsync(900); });
    expect(h.sent[0]!.updatedAt).toBe("2026-12-05T01:00:00Z"); // the OLD stamp, so the api refuses it
    expect(h.sent[0]!.channelSettings).toEqual({ meta: { age_min: 30 } });
  });
});
