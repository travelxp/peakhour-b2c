// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import type { OrderListRow, OrderTotals, OrdersSummary } from "@/lib/api/commerce-orders";

/** Commerce › Orders rendered for real; the hooks are mocked at their edge, with the api's own shapes. */
const h = vi.hoisted(() => ({
  search: "",
  replace: vi.fn(),
  summary: {} as Record<string, unknown>,
  summaryArgs: [] as unknown[][],
  list: {} as Record<string, unknown>,
  listArgs: [] as unknown[][],
  held: {} as Record<string, unknown>,
  page: {} as Record<string, unknown>,
  release: { mutate: vi.fn(), isPending: false },
  codStore: { store: { merchantId: "m1", platform: "shopify" } as { merchantId: string; platform: string } | null },
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(h.search), useRouter: () => ({ replace: h.replace }), usePathname: () => "/dashboard/commerce/orders" }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/components/commerce/commerce-states", () => ({ CommerceGate: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("@/components/commerce/store-required", () => ({ StoreRequired: ({ children }: { children: React.ReactNode }) => children, WhenStore: () => null }));
vi.mock("@/components/support/report-this-button", () => ({ ReportThisButton: () => null }));
vi.mock("@/components/console/window-picker", () => ({ useWindow: () => ({ window: "30d", from: "2026-11-25", to: "2026-12-24", days: 30 }) }));
vi.mock("@/hooks/use-when-zone", () => ({ useWhenZoneState: () => ({ zone: "Asia/Kolkata", status: "ready", unset: false, retry: () => {} }) }));
vi.mock("@/hooks/use-commerce-money", () => ({ useCommerceMoney: () => (n: number, c: string) => `${c} ${(n / 100).toFixed(2)}` }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatNumber: (n: number) => String(n) }) }));
vi.mock("@/hooks/use-can-decide-prices", () => ({ useCommerceAccess: () => ({ canDecide: true, canAct: true }) }));
vi.mock("@/hooks/use-commerce-orders", () => ({
  isMissingRoute: (e: unknown) => (e as { status?: number } | null)?.status === 404,
  useOrdersSummary: (...a: unknown[]) => (h.summaryArgs.push(a), h.summary),
  useOrdersList: (...a: unknown[]) => (h.listArgs.push(a), h.list),
}));
vi.mock("@/hooks/use-commerce-cod-orders", () => {
  const idle = () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false });
  return {
    useCodStore: () => h.codStore,
    useCodOnHold: () => h.held,
    useCodOrdersPage: () => h.page,
    useCodOrdersTable: () => ({ isPending: true, refetch: vi.fn() }),
    useCodOrder: () => ({ isPending: false, isError: false, isSuccess: false, refetch: vi.fn() }),
    useCodOrderAction: () => h.release,
    useMakePayOnlineLink: idle,
    useSaveCodSettings: idle,
    useCodWritesStatus: () => ({ data: { state: "on", message: null, rtoCostPerParcel: null, currency: "INR", askToConfirm: true }, refetch: vi.fn() }),
  };
});

const { OrdersPage } = await import("./orders-page");

const part = (orders = 0, amountMinor = 0) => ({ orders, amountMinor, unknownOrders: 0 });
const totals = (o: Partial<OrderTotals> = {}): OrderTotals => ({ currency: "INR", orders: 4, valueMinor: 10000, unknownOrders: 0, prepaidOrders: 2, codOrders: 2, prepaid: part(2, 5000), codCollected: part(1, 3000), codToCollect: part(1, 2000), prepaidPending: part(), adjusted: part(), switched: part(1, 1000), ...o });
const summary = (o: Record<string, unknown> = {}): OrdersSummary => ({
  available: true, channel: "all", connected: [{ channel: "shopify", label: "Shopify" }, { channel: "woocommerce", label: "WooCommerce" }], ordersRead: true, notRead: [], totals: [totals()],
  byChannel: [{ channel: "shopify", label: "Shopify", totals: [totals({ orders: 3 })] }, { channel: "woocommerce", label: "WooCommerce", totals: [totals({ orders: 1 })] }],
  counts: { orders: 4, prepaid: 2, cod: 2, cancelled: 0, test: 0, testPrepaid: 0, testCod: 0 }, window: { from: "2026-11-25", to: "2026-12-24", days: 30 }, ...o,
} as OrdersSummary);
const row = (o: Partial<OrderListRow> = {}): OrderListRow => ({
  id: "r1", merchantId: "m1", channel: "shopify", label: "Shopify", number: "#1001", items: "Pepper ×2", customerName: "Meera N.", type: "cod", payment: "to_collect", gateway: null,
  amount: { amount: "890", currency: "INR" }, placedAt: "2026-12-20T05:00:00Z", status: "to_ship", adminUrl: null, cod: null, ...o,
});
const listOf = (rows: OrderListRow[], o: Record<string, unknown> = {}) => ({ data: { pages: [{ available: true, channel: "all", rows, nextCursor: null, notRead: [], codUnavailable: false, ...o }] }, isPending: false, isError: false, hasNextPage: false, refetch: vi.fn(), fetchNextPage: vi.fn() });

let container: HTMLDivElement;
let root: Root;
const show = () => act(() => root.render(<OrdersPage />));
const text = () => container.textContent ?? "";
const btn = (t: string) => [...container.querySelectorAll("button")].find((b) => b.textContent?.includes(t));

beforeEach(() => {
  h.search = "";
  h.summaryArgs = [];
  h.listArgs = [];
  h.summary = { data: summary(), isError: false, refetch: vi.fn() };
  h.list = listOf([row()]);
  h.held = { data: { connected: true, rows: [], atLeast: false }, refetch: vi.fn() };
  h.page = { data: { connected: true, whatsapp: { state: "live" }, report: { days: 30, received: 9, confirmed: 7, cancelled: { total: 1, afterDecline: 0 }, prepaid: { orders: 1 } } }, isError: false, refetch: vi.fn() };
  h.codStore = { store: { merchantId: "m1", platform: "shopify" } };
  h.release.mutate = vi.fn();
  h.replace.mockReset();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); document.body.innerHTML = ""; });

describe("Commerce > Orders", () => {
  it("draws the order value tiles, the split with accessible text and the channels, and the list", () => {
    show();
    for (const w of ["Order value", "INR 100.00", "Prepaid received", "COD collected", "COD to collect", "How INR 100.00 splits", "INR 80.00 received so far", "2 prepaid · 2 COD", "All orders", "#1001", "Meera N.", "to collect", "To ship"]) expect(text()).toContain(w);
    expect(container.querySelector('[role="img"]')!.getAttribute("aria-label")).toBe("Prepaid INR 50.00, COD collected INR 30.00, COD to collect INR 20.00");
    // drawn only when there is something in it
    expect(text()).not.toContain("Payment pending");
    // no buttons on the All tab
    expect(btn("Release hold")).toBeUndefined();
    expect(text()).not.toContain("Cash-on-delivery settings");
  });

  it("payment pending and part paid get their own lines, and two currencies are never added", () => {
    h.summary = { data: summary({ totals: [totals({ prepaidPending: part(1, 700), adjusted: part(1, 300), valueMinor: 11000 }), totals({ currency: "USD", valueMinor: 500 })] }), isError: false, refetch: vi.fn() };
    show();
    expect(text()).toContain("Payment pending: INR 7.00");
    expect(text()).toContain("Part paid, refunded or voided: INR 3.00");
    expect(text()).toContain("INR 110.00 + USD 5.00");
  });

  it("a failed read says so with a retry and shows no figure", () => {
    h.summary = { data: undefined, isError: true, error: { status: 500 }, refetch: vi.fn() };
    show();
    expect(text()).toContain("Couldn't load your orders");
    expect(text()).toContain("Try again");
    expect(text()).not.toMatch(/INR|Order value/);
  });

  it("an api without the route keeps the cash-on-delivery page", () => {
    h.summary = { data: undefined, isError: true, error: { status: 404 }, refetch: vi.fn() };
    h.page = { data: { connected: false }, isPending: false, isError: false, refetch: vi.fn() };
    show();
    expect(text()).toContain("Cash-on-delivery orders Peakhour confirms");
    expect(container.querySelector('[role="group"][aria-label="Sales channel"]')).toBeNull();
  });

  it("Amazon says it isn't available yet, asks for no Amazon figures and draws no zeros", () => {
    h.search = "channel=amazon";
    show();
    expect(text()).toContain("Amazon isn't available yet");
    expect(text()).not.toMatch(/INR|Order value/);
    expect(h.summaryArgs.every((a) => a[1] !== "amazon")).toBe(true);
    expect(h.listArgs).toEqual([]);
  });

  it("the tab and channel live in the address and go to the reads", () => {
    h.search = "tab=prepaid&channel=shopify";
    show();
    expect(h.listArgs.at(-1)![1]).toEqual({ tab: "prepaid", channel: "shopify", includeTest: false });
    expect(h.summaryArgs.at(-1)![1]).toBe("shopify");
    expect(text()).toContain("Switched from COD");
    act(() => btn("WooCommerce")!.click());
    expect(h.replace).toHaveBeenCalledWith("/dashboard/commerce/orders?tab=prepaid&channel=woocommerce", { scroll: false });
  });

  it("the COD tab keeps on hold, settings and the row's buttons, and a press names the row's own store", () => {
    h.search = "tab=cod";
    const cod = { id: "r1", label: "#1001", adminUrl: null, total: null, placedAt: null, status: { kind: "confirmed", how: "whatsapp" }, actions: { releaseHold: true, cancel: false, sendPayOnlineLink: false }, payOnlineQuote: null, payOnlineQuoteWhy: null, holdNote: null, customerName: null };
    h.list = listOf([row({ merchantId: "m2", cod: cod as never })]);
    show();
    for (const w of ["On hold", "Cash-on-delivery settings", "Confirmed on WhatsApp", "of 9 Shopify COD orders placed", "Confirmed", "COD orders"]) expect(text()).toContain(w);
    act(() => btn("Release hold")!.click());
    act(() => [...document.body.querySelectorAll('[role="alertdialog"] button')].find((b) => b.textContent === "Release hold")!.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(h.release.mutate).toHaveBeenCalledWith({ id: "r1", merchantId: "m2" }, expect.anything());
  });

  it("WhatsApp not connected is said on the COD tab, and the orders stay", () => {
    h.search = "tab=cod";
    h.page = { data: { connected: true, whatsapp: { state: "not_connected" }, report: null }, isError: false, refetch: vi.fn() };
    show();
    expect(text()).toContain("Connect WhatsApp to confirm cash-on-delivery orders");
    expect(text()).toContain("#1001");
    expect(text()).not.toContain("not shipped until you decide");
  });

  it("WooCommerce on the COD tab has no tools and says so", () => {
    h.search = "tab=cod&channel=woocommerce";
    h.list = listOf([row({ channel: "woocommerce", label: "WooCommerce" })]);
    show();
    expect(text()).toContain("WhatsApp confirmation and holds work with Shopify orders for now");
    expect(text()).not.toContain("On hold");
    expect(text()).not.toContain("Confirmed on WhatsApp");
  });

  it("a WooCommerce-only business gets the page", () => {
    h.codStore = { store: { merchantId: "w1", platform: "woocommerce" } };
    h.search = "tab=cod";
    show();
    expect(text()).toContain("#1001");
    expect(text()).not.toContain("On hold");
    expect(text()).not.toContain("Connect a Shopify store");
  });

  it("held orders are announced on the All tab with the way to them", () => {
    h.held = { data: { connected: true, rows: [{ id: "a" }, { id: "b" }], atLeast: false }, refetch: vi.fn() };
    show();
    expect(text()).toContain("2 cash-on-delivery orders are on hold.");
    act(() => btn("See them")!.click());
    expect(h.replace).toHaveBeenCalledWith("/dashboard/commerce/orders?tab=cod", { scroll: false });
  });

  it("only test orders paid online says why, and offers to show them", () => {
    h.summary = { data: summary({ totals: [totals({ prepaidOrders: 0 })], counts: { orders: 2, prepaid: 0, cod: 2, cancelled: 0, test: 10, testPrepaid: 10, testCod: 0 } }), isError: false, refetch: vi.fn() };
    show();
    expect(text()).toContain("10 prepaid orders are test orders, so they aren't in your sales.");
    act(() => btn("Show 10 test orders")!.click());
    expect(h.listArgs.at(-1)![1]).toMatchObject({ includeTest: true });
  });

  it("a store not read yet is said, and with none read no figure is shown", () => {
    h.summary = { data: summary({ ordersRead: false, totals: [], byChannel: [], notRead: [{ channel: "shopify", label: "Shopify", name: "Table Story" }] }), isError: false, refetch: vi.fn() };
    show();
    expect(text()).toContain("Orders from Table Story (Shopify) haven't been read yet");
    expect(text()).toContain("Not read yet");
    expect(text()).not.toContain("INR");
  });
});
