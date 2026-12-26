// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

/**
 * Commerce home, rendered for real (hooks mocked at their edge, the component and its tiles are the real ones):
 * the at-risk change line, the stock split, the Synced pill (the active store's card only), and a failed read that says so instead of showing 0.
 */
const h = vi.hoisted(() => {
  const ok = (data: unknown) => ({ data, isPending: false, isLoading: false, isError: false, refetch: vi.fn() });
  return {
    ok,
    ordersBefore: undefined as unknown,
    holds: undefined as unknown[] | undefined,
    summary: {} as ReturnType<typeof ok>,
    summaryArgs: [] as unknown[],
    priorArgs: [] as unknown[],
    prior: {} as { isPending: boolean; isSuccess: boolean; isError: boolean; data?: unknown },
    win: { window: "28d", from: "2026-11-26", to: "2026-12-23", compareLabel: "vs prior 28 days" } as { window: string; from: string; to: string; compareLabel: string; days?: number; prevFrom?: string; prevTo?: string },
    sync: {} as ReturnType<typeof ok>,
    stores: {} as ReturnType<typeof ok>,
    active: {} as { store?: { merchantId: string } },
    orders: {} as Record<string, unknown>,
    orderReads: [] as boolean[],
    zone: {} as Record<string, unknown>,
    wa: null as null | Record<string, unknown>,
  };
});
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { ok } = h;
const idle = { mutate: vi.fn(), isPending: false };

vi.mock("@/components/commerce/commerce-states", () => ({ CommerceGate: ({ children }: { children: React.ReactNode }) => children, ConnectStore: () => null, isNoStore: () => false }));
vi.mock("@/components/commerce/store-required", () => ({ StoreRequired: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("@/components/commerce/pending-executions", () => ({ PendingExecutions: () => null }));
vi.mock("@/components/commerce/approve-rec-button", () => ({ ApproveRecButton: () => null, RejectRecButton: () => null, RoleNotice: () => null }));
vi.mock("@/components/console/window-picker", () => ({ useWindow: () => h.win }));
vi.mock("@/lib/zoned-format", () => ({ formatInBusinessZone: (v: string) => `day:${String(v).slice(0, 10)}` }));
vi.mock("@/hooks/use-commerce-money", () => ({ useCommerceMoney: () => (n: number) => `₹${n}` }));
vi.mock("@/hooks/use-commerce-orders", () => ({ useOrdersSummary: (w: { from: string }, _channel?: string, on = true) => (h.orderReads.push(on), h.ordersBefore && w.from === h.win.prevFrom ? h.ordersBefore : h.orders), useOrdersList: () => ({}) }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatNumber: (n: number) => String(n), formatRelativeTime: () => "just now" }) }));
vi.mock("@/hooks/use-business-zone", () => ({ useBusinessZoneState: () => ({ zone: "Asia/Kolkata", ready: true, failed: false, unset: false, retry: vi.fn() }) }));
vi.mock("@/hooks/use-when-zone", () => ({ useWhenZoneState: () => h.zone }));
vi.mock("@/hooks/use-now", () => ({ useNow: () => Date.parse("2026-12-23T10:00:00Z") }));
vi.mock("@/hooks/use-commerce-summary", () => ({ useCommerceSummary: (...args: unknown[]) => (h.summaryArgs.push(args), h.summary), useAtRiskPrior: (w: unknown) => (h.priorArgs.push(w), h.prior) }));
vi.mock("@/hooks/use-commerce-console", () => ({
  useSalesWindow: () => ok({ ordersRead: false, current: null, prior: null, byOwner: null, window: {}, currency: "INR" }),
  useSyncStatus: () => h.sync,
}));
vi.mock("@/hooks/use-commerce-activity", () => ({ useCommerceActivity: () => ok({ items: [] }) }));
vi.mock("@/hooks/use-commerce-catalog", () => ({ useCommerceCatalog: () => ok({ items: [], total: 0 }) }));
vi.mock("@/hooks/use-commerce-cod-orders", () => ({ useCodOnHold: () => ok({ connected: false, rows: [] }), useCodOnHoldByStore: () => h.holds ?? [{ name: "", id: "m1", current: true, q: ok({ connected: false, rows: [] }) }] }));
vi.mock("@/hooks/use-commerce-stores", () => ({ useCommerceStores: () => h.stores }));
vi.mock("@/hooks/use-commerce-offers", () => ({ useOffers: () => ok({ waiting: [] }) }));
vi.mock("@/hooks/use-commerce-recommendations", () => ({ useCommerceRecommendations: () => ok({ items: [], total: 0 }), useDecideRecommendation: () => idle }));
vi.mock("@/hooks/use-commerce-reputation", () => ({ useReviewsList: () => ok({ items: [], total: 0 }) }));
vi.mock("@/hooks/use-wa-marketing", () => ({ useWaOverview: () => h.wa ?? ok({ supported: true, recovery: { recoveredRevenue: [], counts: { recovered: 0 }, windowDays: 30 } }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => h.active }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

const { CommerceHome } = await import("./commerce-home");

const inventory = (over: Record<string, unknown> = {}) => ({ scanned: 142, healthy: 100, watchlist: 20, slow: 15, atRisk: 7, stockValueRetailMinor: 0, inStock: 138, soldOut: 4, ...over });
const summary = (inv: Record<string, unknown> = {}) =>
  ok({
    store: { platform: "shopify", currency: "INR" }, ordersConnected: true, inventory: inventory(inv), assistedOrders: { revenueMinor: 0, count: 0 },
    storefront: { impressions: 0, clicks: 0, addToCart: 0 }, pendingApprovals: 0,
    orderDerived: { switchingOn: false, windowDays: 30, gmvMinor: 0, orderCount: 0, aovMinor: 0 }, entitlements: { commerceAssistant: true },
  });
const priorOk = (count: number, windowDays: number) => ({ isPending: false, isSuccess: true, isError: false, data: { count, scanned: 140, asOf: "2026-11-26T00:00:00.000Z", windowDays } });
const store = (merchantId: string) => ({ merchantId, platform: "shopify", shopDomain: `${merchantId}.myshopify.com`, name: merchantId });

let container: HTMLDivElement;
let root: Root;
const show = () => act(() => root.render(<CommerceHome />));
const tile = (label: string) => [...container.querySelectorAll('[data-slot="tile"]')].find((t) => t.querySelector("span")?.textContent === label) as HTMLElement | undefined;
const synced = () => [...container.querySelectorAll('[data-slot="status-pill"]')].some((p) => p.textContent === "Synced");

beforeEach(() => {
  h.summary = summary();
  h.zone = { zone: "Asia/Kolkata", status: "ready", unset: false, retry: vi.fn() };
  h.wa = null;
  h.orderReads = [];
  h.orders = { data: undefined, isError: false };
  h.summaryArgs = [];
  h.ordersBefore = undefined;
  h.holds = undefined;
  h.priorArgs = [];
  h.prior = priorOk(3, 28);
  h.win = { window: "28d", from: "2026-11-26", to: "2026-12-23", compareLabel: "vs prior 28 days" };
  h.sync = ok({ syncedAt: "2026-12-23T09:40:00Z", failedAt: null, failReason: null });
  h.stores = ok([store("m1")]);
  h.active = { store: store("m1") };
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("the recovered carts tile when the 5 s status poll fails", () => {
  const waData = { supported: true, recovery: { recoveredRevenue: [{ minor: 125000, currency: "INR" }], counts: { recovered: 4 }, windowDays: 30 } };
  it("a failed background refresh keeps the last figure (no 'Couldn't read')", async () => {
    h.wa = { data: waData, isPending: false, isLoading: false, isError: true, refetch: vi.fn() };
    await show();
    const t = tile("Abandoned carts recovered");
    expect(t?.textContent).toContain("4 carts");
    expect(t?.textContent).not.toContain("Couldn't read recovered carts");
  });
  it("with no figure at all, a failed read says so", async () => {
    h.wa = { data: undefined, isPending: false, isLoading: false, isError: true, refetch: vi.fn() };
    await show();
    expect(tile("Abandoned carts recovered")?.textContent).toContain("Couldn't read recovered carts");
  });
});

describe("Commerce home tiles and Stores card", () => {
  it("the at-risk tile says how many more than a window ago, in the bad direction", async () => {
    await show();
    const t = tile("Products at risk of selling out")!;
    expect(t.textContent).toContain("▲ 4 more than 28 days ago");
    expect(t.querySelector('[data-tone="bad"]')).not.toBeNull();
  });

  it("★ONE COUNT ON EVERY SCREEN: the tile's count is the summary's, the Stock page's, whatever the picker says; the summary is asked with no window", async () => {
    const stockPageCount = 7; // the Stock page's own count, from the same scan (inventory counts.at_risk)
    for (const [window, from, to] of [["7d", "2026-12-17", "2026-12-23"], ["28d", "2026-11-26", "2026-12-23"], ["90d", "2026-09-25", "2026-12-23"]] as const) {
      h.win = { window, from, to, compareLabel: `vs prior ${window}` };
      h.summary = summary({ atRisk: stockPageCount });
      h.summaryArgs = [];
      await show();
      expect(tile("Products at risk of selling out")!.textContent).toContain(String(stockPageCount));
      expect(h.summaryArgs.length).toBeGreaterThan(0);
      expect(h.summaryArgs.every((args) => (args as unknown[]).length === 0)).toBe(true);
    }
  });

  it("★the picker decides only the comparison: the prior is read for its days, and the line names that length", async () => {
    h.win = { window: "7d", from: "2026-12-17", to: "2026-12-23", compareLabel: "vs prior 7 days" };
    h.prior = priorOk(3, 7);
    await show();
    expect(h.priorArgs.every((x) => (x as { from: string; to: string }).from === "2026-12-17" && (x as { to: string }).to === "2026-12-23")).toBe(true);
    expect(tile("Products at risk of selling out")!.textContent).toContain("▲ 4 more than 7 days ago");
  });

  it("★the count is drawn while the prior is still loading: no line, the line's height reserved", async () => {
    h.prior = { isPending: true, isSuccess: false, isError: false };
    await show();
    const t = tile("Products at risk of selling out")!;
    expect(t.textContent).toContain("7");
    expect(t.querySelector("[data-tone]")).toBeNull();
    expect(t.querySelector('[data-slot="tile-delta-pending"]')).not.toBeNull();
  });

  it("★a failed prior read is no line (never '0 more'), and the count stays", async () => {
    // even with an older answer still held by the query, a failed read draws no line
    h.prior = { ...priorOk(3, 28), isSuccess: false, isError: true };
    await show();
    const t = tile("Products at risk of selling out")!;
    expect(t.textContent).toContain("7");
    expect(t.querySelector("[data-tone]")).toBeNull();
    expect(t.textContent).not.toMatch(/more|fewer|no change/);
  });

  it("fewer is good, and an unchanged count says so", async () => {
    h.summary = summary({ atRisk: 2 });
    h.prior = priorOk(3, 28);
    await show();
    expect(tile("Products at risk of selling out")!.textContent).toContain("▼ 1 fewer than 28 days ago");
    expect(tile("Products at risk of selling out")!.querySelector('[data-tone="good"]')).not.toBeNull();
    h.summary = summary({ atRisk: 3 });
    await show();
    expect(tile("Products at risk of selling out")!.textContent).toContain("no change from 28 days ago");
  });

  it("★no prior from the api (it could not tell) is NO change line: not 'no change', not a count from zero", async () => {
    for (const data of [null, undefined]) {
      h.prior = { isPending: false, isSuccess: true, isError: false, data };
      await show();
      const t = tile("Products at risk of selling out")!;
      expect(t.textContent).toContain("7");
      expect(t.querySelector("[data-tone]")).toBeNull();
      expect(t.textContent).not.toMatch(/more|fewer|no change/);
    }
  });

  it("the Products tile shows the stock split", async () => {
    await show();
    expect(tile("Products")!.textContent).toContain("138 in stock · 4 sold out");
  });

  it("Synced shows on the active store's card only", async () => {
    await show();
    expect(synced()).toBe(true);
    // no active store: the card is the first store in the list, and the sync read is not its own
    h.active = {};
    await show();
    expect(synced()).toBe(false);
    // the active store is the second in the list: it is its own card, and the sync read is its
    h.active = { store: store("m2") };
    h.stores = ok([store("m1"), store("m2")]);
    await show();
    expect(synced()).toBe(true);
  });

  it("no Synced pill when the last check failed after the last good one", async () => {
    h.sync = ok({ syncedAt: "2026-12-23T09:40:00Z", failedAt: "2026-12-23T09:50:00Z", failReason: "token expired" });
    await show();
    expect(synced()).toBe(false);
    expect(container.textContent).toContain("The last check failed: token expired");
  });

  it("a failed summary read says it couldn't be read, with a retry, and shows no zero", async () => {
    h.summary = { ...ok(undefined), isError: true };
    await show();
    expect(container.textContent).toContain("Couldn't load your store numbers.");
    expect(container.textContent).toContain("Couldn't read your products.");
    expect(container.textContent).not.toContain("0 in stock");
    expect([...container.querySelectorAll("button")].some((b) => b.textContent?.includes("Try again"))).toBe(true);
    expect(tile("Products at risk of selling out")).toBeUndefined();
  });
});

describe("Order value on Commerce home (the Orders page's own read)", () => {
  const part = (orders: number, amountMinor: number) => ({ orders, amountMinor, unknownOrders: 0 });
  const totals = { currency: "INR", orders: 4, valueMinor: 1000, unknownOrders: 0, prepaidOrders: 2, codOrders: 2, prepaid: part(2, 500), codCollected: part(1, 300), codToCollect: part(1, 200), prepaidPending: part(0, 0), statusUnknown: part(0, 0), adjusted: part(0, 0), switched: part(0, 0) };
  const read = (o: Record<string, unknown> = {}) => ({ data: { available: true, ordersRead: true, totals: [totals], notRead: [], counts: { orders: 4 }, ...o }, isError: false });

  it("draws order value with its split, linking to Orders, and average = value / orders", () => {
    h.orders = read();
    show();
    const t = tile("Order value")!;
    expect(t.textContent).toContain("₹1000");
    expect(t.textContent).toContain("4 orders · Prepaid ₹500 · COD ₹500");
    expect(t.getAttribute("href")).toBe("/dashboard/commerce/orders?window=28d");
    expect(tile("Average order")!.textContent).toContain("₹250");
    expect(tile("Sales")).toBeUndefined();
    expect(container.textContent).toContain("Sales by owner (paid orders)");
  });

  it("a failed read is said with a retry, never a zero; a missing route is the same, with no older Sales tile", () => {
    for (const error of [{ status: 500 }, { status: 404, message: "Route not found" }]) {
      const refetch = vi.fn();
      h.orders = { data: undefined, isError: true, error, refetch };
      show();
      expect(tile("Order value")!.textContent).toContain("Couldn't read your orders.");
      expect(tile("Order value")!.textContent).not.toContain("₹");
      expect(tile("Sales")).toBeUndefined();
      act(() => [...container.querySelectorAll("button")].find((b) => b.textContent === "Try again")!.click());
      expect(refetch).toHaveBeenCalled();
    }
  });

  const prior = () => {
    h.win = { window: "30d", from: "2026-11-25", to: "2026-12-24", days: 30, prevFrom: "2026-10-26", prevTo: "2026-11-24", compareLabel: "vs prior 30 days" };
  };

  it("draws a change only between two reads that cover every store in full", () => {
    prior();
    h.orders = read();
    h.ordersBefore = read({ totals: [{ ...totals, valueMinor: 500 }] });
    show();
    expect(tile("Order value")!.querySelector("[data-tone]")).not.toBeNull();
    for (const gap of [{ partial: [{ channel: "shopify", label: "Shopify", name: "Table Story", since: "2026-11-01T00:00:00Z" }] }, { notRead: [{ channel: "shopify", label: "Shopify", name: "Table Story" }] }]) {
      act(() => root.unmount());
      root = createRoot(container);
      h.ordersBefore = read({ totals: [{ ...totals, valueMinor: 500 }], ...gap });
      show();
      expect(tile("Order value")!.querySelector("[data-tone]")).toBeNull();
      expect(tile("Average order")!.querySelector("[data-tone]")).toBeNull();
    }
  });

  it("says from which date a store was read, and never prints a currency nobody gave", () => {
    h.orders = read({ partial: [{ channel: "shopify", label: "Shopify", name: "Table Story", since: "2026-12-10T00:00:00Z" }] });
    show();
    expect(tile("Order value")!.textContent).toContain("read only from day:2026-12-10");
    act(() => root.unmount());
    root = createRoot(container);
    h.orders = read({ totals: [{ ...totals, currency: null, valueMinor: 0, unknownOrders: 4 }] });
    show();
    expect(tile("Order value")!.textContent).toContain("an amount in an unknown currency");
    expect(tile("Average order")!.textContent).not.toContain("₹");
  });

  it("the owner split says it can differ from Orders for WooCommerce cash on delivery, only with such a store", () => {
    show();
    expect(container.textContent).not.toContain("WooCommerce cash-on-delivery order counts here");
    act(() => root.unmount());
    root = createRoot(container);
    h.stores = ok([store("m1"), { ...store("w1"), platform: "woocommerce" }]);
    show();
    expect(container.textContent).toContain("WooCommerce cash-on-delivery order counts here");
  });

  it("the tile links open Orders on the days the tile counted", () => {
    h.orders = read();
    h.win = { window: "custom", from: "2026-11-01", to: "2026-11-30", days: 30, compareLabel: "" };
    show();
    for (const label of ["Order value", "Average order"]) expect(tile(label)!.getAttribute("href")).toBe("/dashboard/commerce/orders?window=custom&from=2026-11-01&to=2026-11-30");
  });

  it("says all stores on both tiles when there is more than one", () => {
    h.orders = read();
    show();
    expect(tile("Order value")!.textContent).not.toContain("all stores");
    h.stores = ok([store("m1"), store("m2")]);
    show();
    for (const label of ["Order value", "Average order"]) expect(tile(label)!.textContent).toContain("all stores");
  });

  it("Needs you counts the held orders of every store, and says a store it could not check", () => {
    const q = (n: number) => ok({ connected: true, rows: Array.from({ length: n }, () => ({ placedAt: null })), atLeast: false });
    h.holds = [{ name: "Table Story", id: "m1", current: true, q: q(1) }, { name: "Walk Club", id: "m2", current: false, q: q(2) }];
    show();
    expect(container.textContent).toContain("3 cash-on-delivery orders on hold");
    expect(container.textContent).toContain("Table Story 1, Walk Club 2");
    const refetch = vi.fn();
    h.holds = [{ name: "Table Story", id: "m1", current: true, q: q(1) }, { name: "Walk Club", id: "m2", current: false, q: { ...ok(undefined), isError: true, refetch } }];
    show();
    expect(container.textContent).toContain("1+ cash-on-delivery orders on hold");
    act(() => [...container.querySelectorAll('[data-slot="needs-you-list"] button')].find((b) => b.textContent === "Try again")!.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(refetch).toHaveBeenCalled();
  });

  it("a connected store not read for the period says so, not 'connect order access'", () => {
    h.orders = read({ ordersRead: false, totals: [], notRead: [{ channel: "shopify", label: "Shopify", name: "Table Story", since: "2026-12-24T00:00:00Z" }] });
    show();
    expect(tile("Order value")!.textContent).toContain("Table Story (Shopify) has been read only from day:2026-12-24");
    expect(tile("Order value")!.textContent).not.toContain("connect order access");
  });

  it("no orders read until the business zone is known; a failed zone read has words and a retry", () => {
    const retry = vi.fn();
    h.orders = read();
    h.zone = { zone: null, status: "pending", unset: false, retry };
    show();
    expect(h.orderReads.length).toBeGreaterThan(0);
    expect(h.orderReads.every((on) => !on)).toBe(true);
    expect(tile("Order value")!.textContent).toContain("Loading your orders");
    h.zone = { zone: null, status: "error", unset: false, retry };
    h.orders = { data: undefined, isError: false };
    show();
    expect(tile("Order value")!.textContent).toContain("Couldn't read your business time zone.");
    act(() => [...container.querySelectorAll("button")].find((b) => b.textContent === "Try again")!.click());
    expect(retry).toHaveBeenCalled();
  });

  it("'connect order access' is for a missing grant only", () => {
    h.orders = read({ ordersRead: false, totals: [], notRead: [{ channel: "shopify", label: "Shopify", name: "Table Story", reason: "no_access" }] });
    show();
    expect(tile("Order value")!.textContent).toContain("connect order access");
    h.orders = read({ ordersRead: false, totals: [], notRead: [{ channel: "shopify", label: "Shopify", name: "Table Story", reason: "not_read" }] });
    show();
    expect(tile("Order value")!.textContent).toContain("Orders from Table Story (Shopify) haven't been read yet");
    expect(tile("Order value")!.textContent).not.toContain("connect order access");
  });

  it("without WhatsApp the holds are unchecked, never 'nothing is waiting', and there is no retry", () => {
    h.holds = [{ name: "Table Story", id: "m1", current: true, q: { ...ok(undefined), isError: true, error: { code: "WHATSAPP_UNAVAILABLE" } } }];
    show();
    const card = container.querySelector('[data-slot="needs-you-list"]')!;
    expect(card.textContent).toContain("Held orders for Table Story can't be checked while WhatsApp isn't available.");
    expect(card.textContent).not.toContain("Nothing is waiting");
    expect(card.textContent).not.toContain("Nothing waiting");
    expect([...card.querySelectorAll("button")].map((b) => b.textContent)).not.toContain("Try again");
    h.holds = [{ name: "Table Story", id: "m1", current: true, q: { ...ok(undefined), isError: true, error: { code: "NOT_SHOPIFY_STORE" } } }];
    show();
    expect(card.textContent).toContain("Nothing is waiting");
  });
});
