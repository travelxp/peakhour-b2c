// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act, useEffect } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({
  merchant: "A" as string,
  put: vi.fn(),
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/lib/api", () => ({ api: { put: h.put, get: vi.fn() } }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: "o1" }, business: { _id: "b1" }, isAuthenticated: true }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ merchantId: h.merchant, path: (p: string) => `${p}?merchantId=${h.merchant}` }) }));

const { useSetTaxRate, TAX_RATE_KEY } = await import("./use-tax-rate");
const { useSetProductCost } = await import("./use-product-cost");

let container: HTMLDivElement;
let root: Root;
let qc: QueryClient;
const probe = {} as { tax: ReturnType<typeof useSetTaxRate>; cost: ReturnType<typeof useSetProductCost> };

function Probe() {
  const t = useSetTaxRate();
  const c = useSetProductCost();
  useEffect(() => {
    probe.tax = t;
    probe.cost = c;
  });
  return null;
}
const render = () => act(() => root.render(<QueryClientProvider client={qc}><Probe /></QueryClientProvider>));

beforeEach(() => {
  h.merchant = "A";
  h.put.mockReset();
  qc = new QueryClient();
  container = document.createElement("div");
  root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); qc.clear(); });

describe("saving a margin input", () => {
  it("a tax save pressed under store A writes A's answer under A's key, never B's, even if the store switches before it answers", async () => {
    let resolve!: (v: unknown) => void;
    h.put.mockReturnValue(new Promise((r) => { resolve = r; }));
    render();
    await act(async () => { probe.tax.mutate(18); });
    expect(h.put).toHaveBeenCalledWith("/v1/commerce/settings/tax-rate?merchantId=A", { taxRatePct: 18 });
    h.merchant = "B";
    render();
    await act(async () => resolve({ taxInclusive: true, taxRatePct: 18, source: "merchant", setPct: 18, learnedPct: null }));
    expect(qc.getQueryData([TAX_RATE_KEY, "o1", "b1", "A"])).toMatchObject({ setPct: 18 });
    expect(qc.getQueryData([TAX_RATE_KEY, "o1", "b1", "B"])).toBeUndefined();
  });

  it("a saved tax rate or cost refreshes the margin reads (pricing plan, tests, recommendations, actions) and the catalog", async () => {
    h.put.mockResolvedValue({ taxInclusive: true, taxRatePct: 5, source: "merchant", setPct: 5, learnedPct: null });
    const spy = vi.spyOn(qc, "invalidateQueries");
    render();
    await act(async () => { probe.tax.mutate(5); });
    const keys = () => spy.mock.calls.map((c) => (c[0] as { queryKey: unknown[] }).queryKey[0]);
    for (const k of ["commerce-pricer", "commerce-pricer-tests", "commerce-recommendations", "commerce-actions"]) expect(keys()).toContain(k);
    spy.mockClear();
    h.put.mockResolvedValue({ productId: "p", cleared: false, variantsUpdated: null });
    await act(async () => { probe.cost.mutate({ productId: "p", cost: "3" }); });
    for (const k of ["commerce-catalog", "commerce-pricer", "commerce-pricer-tests", "commerce-recommendations", "commerce-actions"]) expect(keys()).toContain(k);
  });
});
