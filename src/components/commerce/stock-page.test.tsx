// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

/** STOCK30: "All" is the catalogue, the sales banner tells the truth, and "Not now" sets a restock suggestion aside. */
const h = vi.hoisted(() => ({
  inv: {} as { data?: unknown; isPending: boolean; isFetching?: boolean; error: unknown; refetch: () => void },
  plan: {} as { data?: unknown; isPending: boolean; isError: boolean; error: unknown; refetch: () => void },
  notNow: { data: { days: 30, items: [] as Array<{ sourceProductId: string; until: string }> } },
  setAside: { mutate: vi.fn(), isPending: false },
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const idle = { mutate: vi.fn(), isPending: false, isError: false, data: undefined, error: null };
vi.mock("@/hooks/use-inventory", () => ({ useInventory: () => h.inv, useInventoryDiagnosis: () => idle }));
vi.mock("@/hooks/use-commerce-replenisher", () => ({ useReplenisher: () => h.plan, useReplenisherBrief: () => idle, useProposeRestock: () => idle }));
vi.mock("@/hooks/use-commerce-console", () => ({ useSaveVendorTerms: () => idle, useStockNotNow: () => h.notNow, useSetStockNotNow: () => h.setAside }));
vi.mock("@/hooks/use-commerce-price", () => ({ useCommercePrice: () => ({ peaks: 0, free: true }) }));
vi.mock("@/hooks/use-commerce-money", () => ({ useCommerceMoney: () => (n: number) => String(n) }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatNumber: (n: number) => String(n) }) }));
vi.mock("@/components/console/price-button", () => ({ PriceButton: ({ children }: { children: React.ReactNode }) => <button>{children}</button> }));
vi.mock("@/components/commerce/commerce-states", () => ({ CommerceGate: ({ children }: { children: React.ReactNode }) => children, ConnectStore: () => null, isNoStore: () => false }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), usePathname: () => "/dashboard/commerce/stock" }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { StockPage, StockProvider } = await import("./stock-page");

const item = (i: number, over: Record<string, unknown> = {}) => ({ sourceProductId: `p${i}`, title: `Product ${i}`, stock: 40, stockKnown: true, unitsSold: 0, daysOfCover: null, health: "slow", ...over });
const summary = (over: Record<string, unknown> = {}) => ({
  windowDays: 30, scanned: 199, truncated: false, counts: { healthy: 0, watchlist: 0, slow: 199, at_risk: 0 }, unitsSold: 3,
  sales: { paidOrders: 3, unitsUnmatched: 0, unitsElsewhere: 0, ordersWithoutLines: 0, read: "complete" },
  awaitingPaymentOrders: 0, items: [item(1, { unitsSold: 2 }), item(2), item(3, { stockKnown: false, stock: null })], ...over,
});
const cand = { sourceProductId: "p1", title: "Product 1", currentStock: 5, dailyVelocity: 1, daysOfCover: 5, recommendedRestockQty: 50, onOrder: 0 };

let container: HTMLDivElement;
let root: Root;
const show = () => act(() => root.render(<StockProvider><StockPage /></StockProvider>));
const btn = (label: string) => [...container.querySelectorAll("button")].find((b) => b.textContent?.trim() === label) as HTMLButtonElement | undefined;

beforeEach(() => {
  h.inv = { data: summary(), isPending: false, error: null, refetch: vi.fn() };
  h.plan = { data: { candidates: [cand], scanned: 199, vendors: [], leadTimeDays: 5, targetCoverDays: 20 }, isPending: false, isError: false, error: null, refetch: vi.fn() };
  h.notNow = { data: { days: 30, items: [] } };
  h.setAside = { mutate: vi.fn(), isPending: false };
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("Stock page (STOCK30)", () => {
  it("All is the catalogue the api scanned, not the rows that came back", async () => {
    await show();
    const all = [...container.querySelectorAll('[role="toolbar"] button')].find((b) => b.textContent?.startsWith("All"));
    expect(all?.textContent).toBe("All199");
    expect(container.textContent).toContain("Showing 3 of 199 products, the most urgent first");
  });

  it("says nothing extra on a complete read, and names a partial one instead of 'zero sales'", async () => {
    await show();
    expect(container.querySelector('[role="status"]')).toBeNull();
    h.inv = { data: summary({ unitsSold: 0, sales: { paidOrders: 3, unitsUnmatched: 4, unitsElsewhere: 0, ordersWithoutLines: 0, read: "partial" } }), isPending: false, error: null, refetch: vi.fn() };
    await show();
    expect(container.querySelector('[role="status"]')?.textContent).toMatch(/3 paid orders .* none could be matched/);
  });

  it("names the products whose stock could not be read: unknown, not zero, and nothing when all read", async () => {
    await show();
    expect(container.querySelector('[role="alert"]')).toBeNull();
    h.inv = { data: summary({ stockReadFailed: { count: 25, items: [{ sourceProductId: "p1", title: "Canvas tote" }, { sourceProductId: "p2", title: "Zip hoodie" }] } }), isPending: false, error: null, refetch: vi.fn() };
    await show();
    const alert = container.querySelector('[role="alert"]')?.textContent ?? "";
    expect(alert).toContain("Couldn't read stock for 25 products");
    expect(alert).toContain("unknown, not zero");
    expect(alert).toContain("Canvas tote, Zip hoodie, and 23 more");
    // the banner carries its own Try again, which reads the stock again
    await act(async () => { btn("Try again")?.click(); });
    expect(h.inv.refetch).toHaveBeenCalledTimes(1);
    // while it reads again the button is disabled and says so
    h.inv = { ...h.inv, isFetching: true };
    await show();
    const busy = btn("Reading…") as HTMLButtonElement | undefined;
    expect(busy?.disabled).toBe(true);
  });

  it("Not now sets the suggestion aside; a set-aside product leaves the restock plan until shown again", async () => {
    await show();
    expect(container.textContent).toContain("Restock plan");
    await act(async () => { btn("All199")?.click(); });
    await act(async () => { btn("Not now")?.click(); });
    expect(h.setAside.mutate).toHaveBeenCalledWith({ sourceProductId: "p1" }, expect.anything());
    h.notNow = { data: { days: 30, items: [{ sourceProductId: "p1", until: "2027-01-20T00:00:00.000Z" }] } };
    await show();
    expect(container.textContent).toContain("Show 1 set aside with Not now");
    expect(container.textContent).toContain("0 products at risk");
    await act(async () => { btn("Show 1 set aside with Not now")?.click(); });
    expect(container.textContent).toContain("1 product at risk");
  });
  it("a product the api says already has a proposal shows In Needs you after a fresh load", async () => {
    h.plan = { data: { candidates: [{ ...cand, proposed: true }], scanned: 199, vendors: [], leadTimeDays: 5, targetCoverDays: 20 }, isPending: false, isError: false, error: null, refetch: vi.fn() };
    await show();
    expect(container.textContent).toContain("In Needs you");
  });
  it("a proposals read that failed (proposed null) shows neither the pill nor Propose, says so, and Retry reads again", async () => {
    const refetch = vi.fn();
    h.plan = { data: { candidates: [{ ...cand, proposed: null }], scanned: 199, vendors: [], leadTimeDays: 5, targetCoverDays: 20 }, isPending: false, isError: false, error: null, refetch };
    await show();
    await act(async () => { btn("All199")?.click(); });
    expect(container.textContent).not.toContain("In Needs you");
    expect(btn("Propose")).toBeUndefined();
    expect(container.textContent).toContain("Couldn't check which restocks are already in Needs you");
    await act(async () => { btn("Retry")?.click(); });
    expect(refetch).toHaveBeenCalled();
  });
});
