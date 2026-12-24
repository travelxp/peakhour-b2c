// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import type { CatalogItem } from "@/hooks/use-commerce-catalog";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const h = vi.hoisted(() => ({ search: "", asked: [] as Array<{ id: string; enabled: boolean }>, replaced: [] as string[], single: null as null | { isError?: boolean; isSuccess?: boolean; data?: unknown }, refetch: null as unknown as ReturnType<typeof import("vitest").vi.fn> }));

const row = (id: string, title: string, issues: string[]): CatalogItem => ({
  productId: id, title, imageUrl: null, priceMinor: 249900, currency: "INR", status: "active", channel: "shopify",
  health: { qualityScore: issues.length ? 0.75 : 1, issues }, sourceProductId: `src-${id}`, category: null, vendor: null, stock: 3, unitsSold: 1, unitCost: null, costEditable: false,
});
const catalog = { items: [row("p1", "Kaya Studio Console Table", ["thin_description"]), row("p2", "Teak Bench", [])], total: 2, pages: 1, page: 1, channel: "shopify" };

const far = row("p900", "Far Away Lamp", ["thin_description"]);
vi.mock("@/hooks/use-commerce-catalog", () => ({
  useCommerceCatalog: () => ({ data: catalog, isPending: false, error: null, refetch: vi.fn() }),
  // The one-product read: only asked for an id that is not in the loaded page; it answers for p900.
  useCommerceProduct: (id: string, enabled: boolean) => { h.asked.push({ id, enabled }); if (h.single && enabled) return { data: undefined, isError: false, isSuccess: false, refetch: h.refetch, ...h.single }; return { data: enabled && id === "p900" ? { items: [far] } : undefined, isError: false, isSuccess: enabled && id === "p900", refetch: h.refetch }; },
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
vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard/commerce/products", useRouter: () => ({ replace: (u: string) => { h.replaced.push(u); } }), useSearchParams: () => new URLSearchParams(h.search) }));
// What the page hands the fix panel is the thing under test.
vi.mock("@/components/commerce/fix-listing", () => ({ FixListing: ({ productId, intent, onIntentUsed }: { productId: string; intent?: string | null; onIntentUsed?: () => void }) => <div data-slot="fix" data-product={productId} data-intent={intent ?? ""}><button data-slot="used" onClick={() => onIntentUsed?.()} /></div> }));

const { ProductsPage } = await import("./products-page");

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  h.replaced = [];
  h.single = null;
  h.refetch = vi.fn();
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
  it("a second docked-button click on the already-mounted page opens the new product (intent follows the latest params)", () => {
    h.search = "item=p1";
    act(() => root.render(<ProductsPage />));
    expect(fixPanel()?.dataset.intent).toBe("");
    h.search = "item=p2&fix=details";
    act(() => root.render(<ProductsPage />));
    expect(fixPanel()?.dataset.product).toBe("src-p2");
    expect(fixPanel()?.dataset.intent).toBe("details");
  });
  it("once the fix panel used the intent, fix leaves the address and the rest stays", () => {
    h.search = "item=p1&fix=details";
    act(() => root.render(<ProductsPage />));
    act(() => { (container.querySelector('[data-slot="used"]') as HTMLElement).click(); });
    expect(h.replaced).toHaveLength(1);
    expect(h.replaced[0]).toContain("item=p1");
    expect(h.replaced[0]).not.toContain("fix=");
  });
  it("a failed one-product read says so and offers Retry, not the empty placeholder", () => {
    h.search = "item=p900&fix=details";
    h.single = { isError: true, isSuccess: false };
    act(() => root.render(<ProductsPage />));
    const note = container.querySelector('[data-slot="product-not-opened"]') as HTMLElement;
    expect(note.textContent).toContain("We couldn't open that product");
    act(() => { (note.querySelector("button") as HTMLElement).click(); });
    expect(h.refetch).toHaveBeenCalledTimes(1);
  });
  it("a successful read that finds nothing says the same", () => {
    h.search = "item=p900";
    h.single = { isError: false, isSuccess: true, data: { items: [] } };
    act(() => root.render(<ProductsPage />));
    expect(container.querySelector('[data-slot="product-not-opened"]')).not.toBeNull();
  });
});

describe("no listing issue is a dead end: a title, photo or price goes to the store", () => {
  const links = () => [...container.querySelectorAll<HTMLAnchorElement>('[data-slot="issue-fix-in-store"]')].map((a) => a.href);
  it("links those three to the product in the store's admin, and not the description (Peakhour writes that)", () => {
    h.search = "item=p1";
    const before = catalog.items[0]!;
    catalog.items[0] = { ...row("p1", "Bare Table", ["short_title", "missing_images", "no_price", "thin_description"]), sourceProductId: "777" };
    (catalog as { shopDomain?: string }).shopDomain = "demo.myshopify.com";
    act(() => root.render(<ProductsPage />));
    expect(links()).toEqual(Array(3).fill("https://admin.shopify.com/store/demo/products/777"));
    delete (catalog as { shopDomain?: string }).shopDomain;
    act(() => root.unmount());
    root = createRoot(container);
    act(() => root.render(<ProductsPage />));
    expect(links()).toEqual([]);
    expect(container.querySelectorAll('[data-slot="issue-change-in-store"]')).toHaveLength(3);
    catalog.items[0] = before;
  });
});
