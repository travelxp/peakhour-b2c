// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { createRoot } from "react-dom/client";
import * as React from "react";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const put = vi.hoisted(() => vi.fn());
const store = vi.hoisted(() => ({ merchantId: "m1" as string | null, orgId: "o1" }));
vi.mock("@/lib/api", () => ({ api: { put, get: vi.fn() } }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: store.orgId }, business: { _id: "b1" }, isAuthenticated: true }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ merchantId: store.merchantId, path: (p: string) => p }) }));

const { useSetOwnOfferBudget, OWN_OFFER_BUDGET_KEY } = await import("./use-own-offer-budget");

describe("useSetOwnOfferBudget", () => {
  it("uses the store captured at Save for the path and the cache key, even if the store or org switches mid-save", async () => {
    const view = { ownOfferBudget: { amountMinor: 50000, currency: "GBP" }, storeCurrency: "GBP", storeDecimals: 2, inUse: true, helpLine: "x" };
    let resolve!: (v: unknown) => void;
    put.mockReturnValue(new Promise((r) => { resolve = r; }));
    const qc = new QueryClient();
    const probe: { save?: ReturnType<typeof useSetOwnOfferBudget> } = {};
    function Probe() { const m = useSetOwnOfferBudget(); React.useEffect(() => { probe.save = m; }); return null; }
    const root = createRoot(document.createElement("div"));
    const tree = <QueryClientProvider client={qc}><Probe /></QueryClientProvider>;
    act(() => root.render(tree));
    let p!: Promise<unknown>;
    act(() => { p = probe.save!.mutateAsync(50000); });
    store.merchantId = "m2";
    store.orgId = "o2";
    act(() => root.render(tree));
    await act(async () => { resolve(view); await p; });
    expect(put).toHaveBeenCalledWith("/v1/commerce/settings/offer-budget?merchantId=m1", { amountMinor: 50000, always: true });
    expect(qc.getQueryData([OWN_OFFER_BUDGET_KEY, "o1", "m1", "b1"])).toEqual(view);
    expect(qc.getQueryData([OWN_OFFER_BUDGET_KEY, "o1", "m2", "b1"])).toBeUndefined();
    expect(qc.getQueryData([OWN_OFFER_BUDGET_KEY, "o2", "m1", "b1"])).toBeUndefined();
    expect(qc.getQueryData([OWN_OFFER_BUDGET_KEY, "o2", "m2", "b1"])).toBeUndefined();
    store.merchantId = "m1";
    store.orgId = "o1";
    act(() => root.unmount());
  });
});
