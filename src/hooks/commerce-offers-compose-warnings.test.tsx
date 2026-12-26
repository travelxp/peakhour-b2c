// @vitest-environment jsdom
// ★`marginWarnings: true` goes on EVERY compose, refine and requote (the api does not remember it), and the tick and the raised budget go on approve. Routes are the mounted ones.
import { describe, it, expect, vi } from "vitest";
import { createRoot } from "react-dom/client";
import { act, useEffect } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const h = vi.hoisted(() => ({ post: vi.fn(async () => ({})) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { post: h.post, get: vi.fn() }, newActionKey: () => ({}) };
});
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" }, org: { _id: "o1" }, isAuthenticated: true }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ merchantId: "m1", path: (p: string) => p }) }));

const { useComposeTurn, useComposeRefine, useComposeRequote, useComposeApprove, useChangeOfferLimit } = await import("./use-commerce-offers");

type All = { turn: ReturnType<typeof useComposeTurn>; refine: ReturnType<typeof useComposeRefine>; requote: ReturnType<typeof useComposeRequote>; approve: ReturnType<typeof useComposeApprove>; limit: ReturnType<typeof useChangeOfferLimit> };

async function hooks(client = new QueryClient()): Promise<All> {
  const probe: { all?: All } = {};
  function Probe() {
    const all: All = { turn: useComposeTurn(), refine: useComposeRefine(), requote: useComposeRequote(), approve: useComposeApprove(), limit: useChangeOfferLimit() };
    useEffect(() => { probe.all = all; });
    return null;
  }
  const root = createRoot(document.createElement("div"));
  await act(async () => { root.render(<QueryClientProvider client={client}><Probe /></QueryClientProvider>); });
  return probe.all!;
}

describe("the composer's request bodies", () => {
  it("asks for warnings on compose, refine and requote", async () => {
    const x = await hooks();
    await act(async () => { await x.turn.mutateAsync({ text: "10% off tea" }); });
    await act(async () => { await x.refine.mutateAsync({ sessionId: "s1", depthPercent: 20 }); });
    await act(async () => { await x.requote.mutateAsync({ sessionId: "s1", raiseBudgetToMinor: 500 }); });
    expect(h.post.mock.calls).toEqual([
      ["/v1/commerce/offers/compose", { text: "10% off tea", marginWarnings: true }],
      ["/v1/commerce/offers/compose/refine", { sessionId: "s1", depthPercent: 20, marginWarnings: true }],
      ["/v1/commerce/offers/compose/requote", { sessionId: "s1", raiseBudgetToMinor: 500, marginWarnings: true }],
    ]);
  });

  it("sends the tick and the raise on approve only when there are any, and the limit on its own route", async () => {
    const x = await hooks();
    h.post.mockClear();
    await act(async () => { await x.approve.mutateAsync({ sessionId: "s1", quoteToken: "t", seenConflictIds: ["d1"] }); });
    await act(async () => { await x.approve.mutateAsync({ sessionId: "s1", quoteToken: "t", seenConflictIds: [], approveLowMargin: true, raiseBudgetToMinor: 900 }); });
    await act(async () => { await x.limit.mutateAsync({ campaignId: "c1", spendLimitMinor: 400 }); });
    const calls = h.post.mock.calls as unknown as Array<[string, unknown]>;
    expect(calls[0]![1]).toEqual({ sessionId: "s1", seenConflictIds: ["d1"] });
    expect(calls[1]![1]).toEqual({ sessionId: "s1", seenConflictIds: [], approveLowMargin: true, raiseBudgetToMinor: 900 });
    expect(calls[2]).toEqual(["/v1/commerce/offers/c1/limit", { spendLimitMinor: 400 }]);
  });
});

describe("a saved limit", () => {
  it("is on the card at once, from the api's answer, even if the re-read never lands", async () => {
    const client = new QueryClient();
    const key = ["commerce-own-offer-budget", "o1", "m1", "b1"];
    client.setQueryData(key, { budget: { freeMinor: 100, offers: [{ campaignId: "c1", limitMinor: 900, givenMinor: 5 }] } });
    const x = await hooks(client);
    h.post.mockResolvedValueOnce({ spendLimitMinor: 400, givenMinor: 7, budgetFreeMinor: 600 });
    await act(async () => { await x.limit.mutateAsync({ campaignId: "c1", spendLimitMinor: 400 }); });
    expect(client.getQueryData(key)).toEqual({ budget: { freeMinor: 600, offers: [{ campaignId: "c1", limitMinor: 400, givenMinor: 7 }] } });
  });
});
