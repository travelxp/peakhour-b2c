// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({ get: vi.fn(async (path: string) => ({ connected: true, rows: [{ id: path }], atLeast: false })) }));
vi.mock("@/lib/api", () => ({ api: { get: h.get } }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ isAuthenticated: true, org: { _id: "o1" }, business: { _id: "b1" } }) }));
vi.mock("@/providers/active-store-provider", () => {
  const store = (merchantId: string, platform: string) => ({ merchantId, platform, name: merchantId, shopDomain: merchantId, currency: "INR", primary: false });
  const stores = [store("a", "shopify"), store("w", "woocommerce"), store("b", "shopify")];
  return { useActiveStore: () => ({ stores, store: stores[0], merchantId: "a", pick: vi.fn(), path: (p: string) => `${p}?merchantId=a` }) };
});

const { useCodOnHoldByStore } = await import("./use-commerce-cod-orders");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("what is on hold", () => {
  it("is read for every Shopify store, not only the picked one", async () => {
    const record = vi.fn<(v: ReturnType<typeof useCodOnHoldByStore>) => void>();
    const Probe = () => {
      record(useCodOnHoldByStore());
      return null;
    };
    const root = createRoot(document.createElement("div"));
    await act(async () => root.render(<QueryClientProvider client={new QueryClient()}><Probe /></QueryClientProvider>));
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(record.mock.lastCall![0].map((s) => [s.name, s.current, s.q.data?.rows.length])).toEqual([["a", true, 1], ["b", false, 1]]);
    expect(h.get.mock.calls.map((c) => c[0])).toEqual(["/v1/commerce/cod-orders/on-hold?merchantId=a", "/v1/commerce/cod-orders/on-hold?merchantId=b"]);
    act(() => root.unmount());
  });
});
