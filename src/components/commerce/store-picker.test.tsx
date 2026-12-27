// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRoot } from "react-dom/client";
import { act } from "react";

const h = vi.hoisted(() => ({ path: "", active: {} as Record<string, unknown> }));
vi.mock("next/navigation", () => ({ usePathname: () => h.path }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => h.active }));

const { StorePicker } = await import("./store-picker");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const store = (merchantId: string, platform: string) => ({ merchantId, platform, name: merchantId, shopDomain: merchantId, currency: "INR", primary: false });
const active = (stores: ReturnType<typeof store>[]) => ({ stores, store: stores[0], merchantId: stores[0]!.merchantId, pick: vi.fn(), path: (p: string) => p });

describe("the store picker on Orders", () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  afterEach(() => vi.clearAllMocks());
  const draw = (path: string, stores: ReturnType<typeof store>[]) => {
    h.path = path;
    h.active = active(stores);
    act(() => root.render(<StorePicker />));
    return host.textContent ?? "";
  };

  it("is named for the tools it drives, and is gone when only one store has them", () => {
    expect(draw("/dashboard/commerce/orders", [store("a", "shopify"), store("b", "shopify")])).toContain("Store for cash-on-delivery tools");
    expect(draw("/dashboard/commerce/orders", [store("a", "shopify"), store("w", "woocommerce")])).toBe("");
    expect(draw("/dashboard/commerce/stock", [store("a", "shopify"), store("w", "woocommerce")])).toContain("Store");
  });
});
