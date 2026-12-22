// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import type { CatalogItem } from "@/hooks/use-commerce-catalog";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const h = vi.hoisted(() => ({ search: "", asked: [] as Array<{ id: string; enabled: boolean }> }));

const row = (id: string, title: string, issues: string[]): CatalogItem => ({
  productId: id, title, imageUrl: null, priceMinor: 249900, currency: "INR", status: "active", channel: "shopify",
  health: { qualityScore: issues.length ? 0.75 : 1, issues }, sourceProductId: `src-${id}`, category: null, vendor: null, stock: 3, unitsSold: 1, unitCost: null, costEditable: false,
});
const catalog = { items: [row("p1", "Kaya Studio Console Table", ["thin_description"]), row("p2", "Teak Bench", [])], total: 2, pages: 1, page: 1, channel: "shopify" };

const far = row("p900", "Far Away Lamp", ["thin_description"]);
vi.mock("@/hooks/use-commerce-catalog", () => ({
  useCommerceCatalog: () => ({ data: catalog, isPending: false, error: null, refetch: vi.fn() }),
  // The one-product read: only asked for an id that is not in the loaded page; it answers for p900.
  useCommerceProduct: (id: string, enabled: boolean) => { h.asked.push({ id, enabled }); return { data: enabled && id === "p900" ? { items: [far] } : undefined }; },
  LISTING_ISSUE_LABEL: { thin_description: "Description too thin" },
}));
vi.mock("@/hooks/use-commerce-console", () => ({ useResync: () => ({ mutate: vi.fn(), isPending: false, isError: false }), useSyncStatus: () => ({ data: undefined }) }));
vi.mock("@/hooks/use-search-visibility", () => ({ useSearchVisibility: () => ({ data: undefined }) }));
vi.mock("@/hooks/use-commerce-money", () => ({ useCommerceMoney: () => (m: number | null) => String(m) }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatNumber: (n: number) => String(n) }) }));
vi.mock("@/hooks/use-can-decide-prices", () => ({ useCommerceAccess: () => ({ known: true, canDecide: true, canAct: true }) }));
vi.mock("@/hooks/use-product-cost", () => ({ useSetProductCost: () => ({ mutate: vi.fn(), isPending: false }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ merchantId: "m1", platform: "shopify" }) }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" } }) }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("@/components/commerce/commerce-states", () => ({ CommerceGate: ({ children }: { children: React.ReactNode }) => children, ConnectStore: () => null, isNoStore: () => false }));
vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard/commerce/products", useRouter: () => ({ replace: () => {} }), useSearchParams: () => new URLSearchParams(h.search) }));
// What the page hands the fix panel is the thing under test.
vi.mock("@/components/commerce/fix-listing", () => ({ FixListing: ({ productId, intent }: { productId: string; intent?: string | null }) => <div data-slot="fix" data-product={productId} data-intent={intent ?? ""} /> }));

const { ProductsPage } = await import("./products-page");

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });
const fixPanel = () => container.querySelector('[data-slot="fix"]') as HTMLElement | null;

describe("Products page opened from an Ask answer's button", () => {
  it("?item=<id>&fix=details opens that product's listing with the fix intent", () => {
    h.search = "item=p1&fix=details";
    act(() => root.render(<ProductsPage />));
    expect(container.textContent).toContain("Kaya Studio Console Table listing".replace(" listing", ""));
    expect(fixPanel()?.dataset.product).toBe("src-p1");
    expect(fixPanel()?.dataset.intent).toBe("details");
  });
  it("?item=<id> alone opens the listing with no intent, and a bad ?fix= value is ignored", () => {
    h.search = "item=p1";
    act(() => root.render(<ProductsPage />));
    expect(fixPanel()?.dataset.intent).toBe("");
    act(() => root.unmount());
    root = createRoot(container);
    h.search = "item=p1&fix=delete";
    act(() => root.render(<ProductsPage />));
    expect(fixPanel()?.dataset.intent).toBe("");
  });
  it("an id outside the loaded page is fetched by itself and opens its fix panel too", () => {
    h.search = "item=p900&fix=details";
    h.asked = [];
    act(() => root.render(<ProductsPage />));
    expect(h.asked.at(-1)).toEqual({ id: "p900", enabled: true });
    expect(container.textContent).toContain("Far Away Lamp");
    expect(fixPanel()?.dataset.product).toBe("src-p900");
    expect(fixPanel()?.dataset.intent).toBe("details");
  });
  it("an id already in the page makes no extra read", () => {
    h.search = "item=p1";
    h.asked = [];
    act(() => root.render(<ProductsPage />));
    expect(h.asked.every((a) => a.enabled === false)).toBe(true);
  });
  it("an id that is not in the store opens no listing", () => {
    h.search = "item=nope&fix=details";
    act(() => root.render(<ProductsPage />));
    expect(fixPanel()).toBeNull();
  });
});
