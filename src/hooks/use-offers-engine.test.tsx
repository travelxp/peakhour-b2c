// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { createRoot } from "react-dom/client";
import * as React from "react";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const put = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({ api: { put, get: vi.fn() } }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: "o1" }, isAuthenticated: true }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ merchantId: "m1", path: (p: string) => p }) }));

const { useSetOffersEngine, OFFERS_ENGINE_KEY } = await import("./use-offers-engine");

describe("useSetOffersEngine", () => {
  it("writes the api's answer into the switch's own key at once, so it reads the new value straight after success", async () => {
    const view = { offersEngine: "off", offLine: "x", tasks: [] };
    put.mockResolvedValue(view);
    const qc = new QueryClient();
    const key = [OFFERS_ENGINE_KEY, "o1", "m1"];
    qc.setQueryData(key, { offersEngine: "on", offLine: null, tasks: [] });
    const probe: { mutate?: ReturnType<typeof useSetOffersEngine>["mutateAsync"] } = {};
    function Probe() { const m = useSetOffersEngine(); React.useEffect(() => { probe.mutate = m.mutateAsync; }); return null; }
    const root = createRoot(document.createElement("div"));
    act(() => root.render(<QueryClientProvider client={qc}><Probe /></QueryClientProvider>));
    await act(async () => { await probe.mutate!("off"); });
    expect(qc.getQueryData(key)).toEqual(view);
    expect(put).toHaveBeenCalledWith("/v1/commerce/settings/offers-engine", { value: "off" });
    act(() => root.unmount());
  });

  it("saving also refreshes Offers and its composer check, so the composer unlocks", async () => {
    put.mockResolvedValue({ offersEngine: "on", offLine: null, tasks: [] });
    const qc = new QueryClient();
    const spy = vi.spyOn(qc, "invalidateQueries");
    const probe: { mutate?: ReturnType<typeof useSetOffersEngine>["mutateAsync"] } = {};
    function Probe() { const m = useSetOffersEngine(); React.useEffect(() => { probe.mutate = m.mutateAsync; }); return null; }
    const root = createRoot(document.createElement("div"));
    act(() => root.render(<QueryClientProvider client={qc}><Probe /></QueryClientProvider>));
    await act(async () => { await probe.mutate!("on"); });
    const keys = spy.mock.calls.map((c) => JSON.stringify((c[0] as { queryKey: unknown[] }).queryKey));
    expect(keys).toContain(JSON.stringify(["commerce-offers", "compose-blockers"]));
    expect(keys).toContain(JSON.stringify(["commerce-offers"]));
    act(() => root.unmount());
  });
});
