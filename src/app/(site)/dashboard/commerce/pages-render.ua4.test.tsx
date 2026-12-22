// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/**
 * Every Commerce route's REAL page.tsx, opened the way a visitor opens it: inside the real Commerce layout providers (the picked store),
 * with the real feature gate, the real window picker and every page-level provider (Stock, Pricing). Only the network, next/navigation,
 * next/dynamic and the session (the dashboard layout supplies it) are stubbed. A header button that sits above a provider it needs
 * throws here, which is how /content/linkedin and /content/x went down for every visit (b2c #991).
 */
const redirectMock = vi.fn((to: string) => {
  throw new Error(`NEXT_REDIRECT ${to}`);
});
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(""),
  usePathname: () => "/dashboard/commerce",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  redirect: (to: string) => redirectMock(to),
}));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("@/providers/auth-provider", () => ({
  useAuth: () => ({
    user: { _id: "u1", role: "owner" },
    business: { _id: "b1", name: "Test business" },
    org: { _id: "o1" },
    isLoading: false,
    entitlements: { features: { includes: () => true }, plan: "suite", country: "IN", currency: "INR" },
  }),
}));

// The layout waits for the business's stores before it shows a page; one store read, answered, so the page itself is what opens.
vi.mock("@/hooks/use-commerce-stores", () => ({
  useCommerceStores: () => ({
    data: [{ merchantId: "m1", name: "Test store", shopDomain: "test.myshopify.com", platform: "shopify", isPrimary: true }],
    isSuccess: true,
    isError: false,
    isPending: false,
  }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { ActiveStoreProvider } = await import("@/providers/active-store-provider");
const pages = {
  "/dashboard/commerce": (await import("./page")).default,
  "/dashboard/commerce/products": (await import("./products/page")).default,
  "/dashboard/commerce/stock": (await import("./stock/page")).default,
  "/dashboard/commerce/pricing": (await import("./pricing/page")).default,
  "/dashboard/commerce/offers": (await import("./offers/page")).default,
  "/dashboard/commerce/orders": (await import("./orders/page")).default,
  "/dashboard/commerce/rails": (await import("./rails/page")).default,
  "/dashboard/commerce/reviews": (await import("./reviews/page")).default,
  "/dashboard/commerce/assistant": (await import("./assistant/page")).default,
  "/dashboard/commerce/carts": (await import("./carts/page")).default,
  "/dashboard/commerce/promos": (await import("./promos/page")).default,
} as const;
const redirects = {
  "/dashboard/commerce/catalog": { page: (await import("./catalog/page")).default, to: "/dashboard/commerce/products" },
  "/dashboard/commerce/inventory": { page: (await import("./inventory/page")).default, to: "/dashboard/commerce/stock" },
  "/dashboard/commerce/win-back": { page: (await import("./win-back/page")).default, to: "/dashboard/commerce/carts" },
  "/dashboard/commerce/broadcasts": { page: (await import("./broadcasts/page")).default, to: "/dashboard/commerce/promos" },
  "/dashboard/commerce/channels": { page: (await import("./channels/page")).default, to: "/dashboard/commerce/assistant" },
  "/dashboard/commerce/knowledge": { page: (await import("./knowledge/page")).default, to: "/dashboard/commerce/assistant?tab=knowledge" },
  "/dashboard/commerce/autopilot": { page: (await import("./autopilot/page")).default, to: "/dashboard/settings/autonomy" },
} as const;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  redirectMock.mockClear();
  // jsdom has no element scrolling; the assistant's chat scrolls to its last message.
  Element.prototype.scrollTo = vi.fn();
  // Reads never answer: every page must open on its loading state without a throw.
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("Commerce pages open", () => {
  it.each(Object.entries(pages))("%s opens with a title", async (_route, Page) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <ActiveStoreProvider>
            <Page />
          </ActiveStoreProvider>
        </QueryClientProvider>,
      ),
    );
    expect(host.querySelector("h1")).not.toBeNull();
  });

  it.each(Object.entries(redirects))("the old address %s redirects to its new home", async (_route, { page, to }) => {
    await expect(page({ searchParams: Promise.resolve({}) })).rejects.toThrow(`NEXT_REDIRECT ${to}`);
  });
});
