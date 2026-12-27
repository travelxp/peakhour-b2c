// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

const h = vi.hoisted(() => ({ list: {} as { data?: Array<{ primary: boolean }>; isError?: boolean }, merchantId: undefined as string | undefined, reads: 0 }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/hooks/use-commerce-stores", () => ({ useCommerceStores: () => h.list }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ merchantId: h.merchantId, path: (p: string) => p, stores: [], store: null }) }));
vi.mock("@/components/upgrade/feature-gate", () => ({ FeatureGate: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
// Any read by the page counts, and answers what the api answers a business with no store.
const noStore = () => { h.reads += 1; return { data: undefined, isPending: false, isError: true, error: { status: 400, code: "NO_STORE_CONNECTED" }, refetch: vi.fn() }; };
vi.mock("@/hooks/use-wa-marketing", async (orig) => ({ ...(await orig<object>()), useWaOverview: noStore, useBroadcasts: noStore }));
vi.mock("@/hooks/use-commerce-summary", () => ({ useCommerceSummary: noStore }));
vi.mock("@/hooks/use-commerce-recommendations", () => ({ useCommerceRecommendations: noStore, useDecideRecommendation: noStore }));

const { StoreRequired, WhenStore } = await import("./store-required");
const { CommerceHome } = await import("./commerce-home");
const { CartsPage } = await import("./win-back");
const { PromosPage } = await import("./broadcasts");

let container: HTMLDivElement;
let root: Root;
const show = (node: React.ReactNode) => act(() => root.render(node));
beforeEach(() => {
  h.list = { data: [] }; h.merchantId = undefined; h.reads = 0;
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });

describe("a business with no store", () => {
  it.each([["Commerce home", CommerceHome], ["Abandoned carts", CartsPage], ["Promo messages", PromosPage]] as const)("%s asks for a store, never says a read failed, and sends no read", (_name, Page) => {
    show(<Page />);
    expect(container.textContent).toContain("Connect a store");
    expect(container.textContent).not.toContain("Couldn't load");
    expect(h.reads).toBe(0);
  });
});

describe("StoreRequired", () => {
  const page = <StoreRequired what="Commerce"><p>the page</p></StoreRequired>;
  it("shows the page with a primary storefront", () => { h.list = { data: [{ primary: true }] }; show(page); expect(container.textContent).toBe("the page"); });
  it("asks for a store when the only shop is a marketplace one that is not named", () => { h.list = { data: [{ primary: false }] }; show(page); expect(container.textContent).toContain("Connect a store"); });
  it("shows the page for a named shop", () => { h.list = { data: [{ primary: false }, { primary: false }] }; h.merchantId = "m1"; show(page); expect(container.textContent).toBe("the page"); });
  it("a failed store list is not read as no store", () => { h.list = { data: undefined, isError: true }; show(page); expect(container.textContent).toBe("the page"); });
});

describe("WhenStore (header actions that act on a store)", () => {
  const actions = <WhenStore><button type="button">Open Products</button></WhenStore>;
  it("draws them with a store", () => { h.list = { data: [{ primary: true }] }; show(actions); expect(container.textContent).toBe("Open Products"); });
  it("draws nothing for a business with no store", () => { h.list = { data: [] }; show(actions); expect(container.textContent).toBe(""); });
  it("draws them while the list loads or after it failed: nothing is hidden on a guess", () => {
    h.list = { data: undefined }; show(actions); expect(container.textContent).toBe("Open Products");
    h.list = { data: undefined, isError: true }; show(actions); expect(container.textContent).toBe("Open Products");
  });
});
