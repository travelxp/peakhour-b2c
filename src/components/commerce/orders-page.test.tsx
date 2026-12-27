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
  codStore: {} as Record<string, unknown>,
  byStore: [] as Record<string, unknown>[],
  linked: {} as Record<string, unknown>,
  linkedArgs: [] as unknown[][],
  settings: true,
  win: {} as Record<string, unknown>,
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(h.search), useRouter: () => ({ replace: h.replace }), usePathname: () => "/dashboard/commerce/orders" }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/components/commerce/commerce-states", () => ({ CommerceGate: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("@/components/commerce/store-required", () => ({ StoreRequired: ({ children }: { children: React.ReactNode }) => children, WhenStore: () => null }));
vi.mock("@/components/support/report-this-button", () => ({ ReportThisButton: () => null }));
vi.mock("@/components/console/window-picker", () => ({ useWindow: () => h.win, WindowPicker: () => null }));
vi.mock("@/lib/zoned-format", () => ({ formatInBusinessZone: (v: string) => `day:${String(v).slice(0, 10)}` }));
vi.mock("@/hooks/use-when-zone", () => ({ useWhenZoneState: () => ({ zone: "Asia/Kolkata", status: "ready", unset: false, retry: () => {} }) }));
vi.mock("@/hooks/use-commerce-money", () => ({ useCommerceMoney: () => (n: number, c: string) => `${c} ${(n / 100).toFixed(2)}` }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatNumber: (n: number) => String(n) }) }));
vi.mock("@/hooks/use-can-decide-prices", () => ({ useCommerceAccess: () => ({ canDecide: true, canAct: true }) }));
vi.mock("@/hooks/use-commerce-orders", () => ({
  useLinkedOrder: (...a: unknown[]) => (h.linkedArgs.push(a), h.linked),
  useOrdersSummary: (...a: unknown[]) => (h.summaryArgs.push(a), h.summary),
  useOrdersList: (...a: unknown[]) => (h.listArgs.push(a), h.list),
}));
vi.mock("@/hooks/use-commerce-cod-orders", () => {
  const idle = () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false });
  return {
    useCodStore: () => h.codStore,
    useCodOnHold: () => h.held,
    useCodOnHoldByStore: () => h.byStore.length ? h.byStore : [{ name: "", id: "m1", current: true, q: h.held }],
    useCodOrdersPage: () => h.page,
    useCodOrderAction: () => h.release,
    useMakePayOnlineLink: () => ({ mutate: vi.fn(), isPending: false, mutateAsync: async () => ({ link: { url: "https://pay.example/x", kind: "k", expiresAt: "", discountPct: 5, amountDueFormatted: null } }) }),
    useSaveCodSettings: idle,
    useCodWritesStatus: () => ({ data: { state: "on", message: null, rtoCostPerParcel: null, currency: "INR", askToConfirm: true }, refetch: vi.fn() }),
  };
});

const { OrdersPage } = await import("./orders-page");
const { clampOrdersWindow } = await import("@/lib/api/commerce-orders");

const part = (orders = 0, amountMinor = 0) => ({ orders, amountMinor, unknownOrders: 0 });
const totals = (o: Partial<OrderTotals> = {}): OrderTotals => ({ currency: "INR", orders: 4, valueMinor: 10000, unknownOrders: 0, prepaidOrders: 2, codOrders: 2, prepaid: part(2, 5000), codCollected: part(1, 3000), codToCollect: part(1, 2000), prepaidPending: part(), statusUnknown: part(), adjusted: part(), switched: part(1, 1000), ...o });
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
  h.codStore = { store: { merchantId: "m1", platform: "shopify" }, pick: vi.fn() };
  h.byStore = [];
  h.linked = { isError: false, refetch: vi.fn() };
  h.linkedArgs = [];
  h.win = { window: "30d", from: "2026-11-25", to: "2026-12-24", days: 30 };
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
    for (const w of ["On hold", "Cash-on-delivery settings", "Confirmed by the shopper", "78% · on WhatsApp or by paying online", "Confirmed", "COD orders"]) expect(text()).toContain(w);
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
    expect(text()).not.toContain("Confirmed by the shopper");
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

  const codRow = { id: "r1", label: "#1001", adminUrl: null, total: null, placedAt: null, status: { kind: "waiting", worthChecking: null }, actions: { releaseHold: true, cancel: false, sendPayOnlineLink: true }, payOnlineQuote: { pct: 5, amountDue: "95.00", currency: "INR" }, payOnlineQuoteWhy: null, holdNote: null, customerName: null, request: null, conversationId: null };

  it("an order a link named has its buttons on the All tab", () => {
    h.search = "order=r1&store=m1";
    h.list = listOf([row({ cod: codRow as never }), row({ id: "r2", number: "#1002", cod: { ...codRow, id: "r2" } as never })]);
    show();
    expect(container.querySelectorAll("button").length).toBeGreaterThan(0);
    expect(container.querySelector('[data-order-id="r1"]')!.textContent).toContain("Release hold");
    expect(container.querySelector('[data-order-id="r2"]')!.textContent).not.toContain("Release hold");
  });

  it("a linked order the list does not draw is read from its own store, held or not, and is gone only when the api says so", () => {
    h.search = "tab=cod&order=w9";
    h.page = { data: { connected: true, whatsapp: { state: "not_connected" }, report: null }, isError: false, refetch: vi.fn() };
    h.held = { data: { connected: true, rows: [{ id: "other", label: "#9", actions: {}, status: { kind: "on_hold" } }], atLeast: false }, refetch: vi.fn() };
    h.linked = { data: { row: row({ id: "w9", number: "#W9", channel: "woocommerce", label: "WooCommerce" }), codUnavailable: false }, isError: false, refetch: vi.fn() };
    show();
    expect(h.linkedArgs.at(-1)).toEqual(["w9", true]);
    expect(container.querySelector('[aria-label="The order from your link"]')!.textContent).toContain("#W9");
    expect(text()).not.toContain("gone");
    act(() => root.unmount());
    root = createRoot(container);
    h.linked = { isError: true, error: { status: 404, code: "NOT_FOUND" }, refetch: vi.fn() };
    show();
    expect(text()).not.toContain("gone or not this store");
    expect(text()).toContain("Couldn't load that order");
    act(() => root.unmount());
    root = createRoot(container);
    h.linked = { isError: true, error: { status: 404, code: "ORDER_NOT_FOUND" }, refetch: vi.fn() };
    show();
    expect(text()).toContain("This order is gone or not this store");
  });

  it("a custom range over a year is moved up to a year, not refused", () => {
    h.win = { window: "custom", from: "2024-01-01", to: "2026-12-24", days: 1089 };
    show();
    expect(h.summaryArgs.at(-1)![0]).toMatchObject({ from: "2025-12-25", to: "2026-12-24", days: 365 });
    expect(h.listArgs.at(-1)![0]).toMatchObject({ from: "2025-12-25" });
  });

  it("a totals read that fails or is loading keeps the tabs, the list and the settings", () => {
    h.search = "tab=cod";
    for (const summaryState of [{ isError: true, error: { status: 400 } }, { isError: false }]) {
      h.summary = { data: undefined, refetch: vi.fn(), ...summaryState };
      show();
      expect(text()).toContain("#1001");
      expect(text()).toContain("Cash-on-delivery settings");
      expect(container.querySelector('[data-orders="ready"]')).not.toBeNull();
    }
  });

  it("refused or not connected tools draw no settings, no tile and no On hold", () => {
    h.search = "tab=cod";
    for (const page of [{ data: undefined, isError: true, error: { code: "NOT_SHOPIFY_STORE" } }, { data: { connected: false, whatsapp: null, report: null }, isError: false }]) {
      h.page = { refetch: vi.fn(), ...page };
      show();
      for (const w of ["Cash-on-delivery settings", "Confirmed by the shopper", "Nothing on hold"]) expect(text()).not.toContain(w);
      expect(text()).toContain("#1001");
    }
  });

  it("an unknown currency is said, never printed as a currency", () => {
    h.summary = { data: summary({ totals: [totals({ currency: null, valueMinor: 0, unknownOrders: 4 })], byChannel: [] }), isError: false, refetch: vi.fn() };
    for (const tab of ["", "tab=prepaid", "tab=cod"]) {
      h.search = tab;
      h.list = listOf([]);
      show();
      expect(text()).not.toMatch(/null|USD|\$/);
      expect(text()).toContain("an amount in an unknown currency");
    }
  });

  it("holds of every store are announced by name, and the tools say which store they are for", () => {
    const q = (n: number) => ({ data: { connected: true, rows: Array.from({ length: n }, (_, i) => ({ id: `h${i}`, label: "#h", actions: {}, status: { kind: "on_hold" } })), atLeast: false }, isError: false, refetch: vi.fn() });
    const pick = vi.fn();
    h.codStore = { store: { merchantId: "m1", platform: "shopify", name: "Table Story" }, stores: [{}, {}], pick };
    h.byStore = [{ name: "Table Story", id: "m1", current: true, q: q(0) }, { name: "Walk Club", id: "m2", current: false, q: q(2) }];
    show();
    expect(text()).toContain("2 cash-on-delivery orders are on hold (Walk Club 2).");
    act(() => btn("See them")!.click());
    expect(pick).toHaveBeenCalledWith("m2");
    h.search = "tab=cod";
    show();
    expect(text()).toContain("On hold · Table Story");
    expect(text()).toContain("Settings for Table Story");
    act(() => btn("Show Walk Club")!.click());
    expect(pick).toHaveBeenCalledTimes(2);
  });

  it("a store not read is never 'no orders in this period', and the date it was read from is said", () => {
    const gaps = { notRead: [], partial: [{ channel: "shopify", label: "Shopify", name: "Table Story", since: "2026-12-10T00:00:00Z", checkedAt: null }] };
    h.summary = { data: summary({ totals: [], byChannel: [], counts: { orders: 0, prepaid: 0, cod: 0, cancelled: 0, test: 0, testPrepaid: 0, testCod: 0 }, ...gaps }), isError: false, refetch: vi.fn() };
    h.list = listOf([], gaps);
    show();
    expect(text()).toContain("have been read only from day:2026-12-10");
    expect(text()).toContain("Not fully read");
    expect(text()).not.toContain("No orders in this period");
    expect(text()).not.toContain("0 orders");
    h.list = listOf([], { notRead: [{ channel: "shopify", label: "Shopify", name: "Table Story" }] });
    show();
    expect(text()).toContain("These orders haven't all been read yet");
  });

  const held = (ids: string[]) => ({ data: { connected: true, rows: ids.map((id) => ({ id, label: "#h", actions: {}, status: { kind: "on_hold" } })), atLeast: false }, isError: false, refetch: vi.fn() });
  const off = { data: { connected: true, whatsapp: { state: "not_connected" }, report: null }, isError: false, refetch: vi.fn() };

  it("with nothing read, no tab and no tile says a number", () => {
    const none = { orders: null, prepaid: null, cod: null, cancelled: null, test: null, testPrepaid: null, testCod: null };
    h.summary = { data: summary({ ordersRead: false, totals: [], byChannel: [], counts: none }), isError: false, refetch: vi.fn() };
    h.list = listOf([]);
    for (const tab of ["", "tab=prepaid", "tab=cod"]) {
      h.search = tab;
      show();
      expect(text()).not.toMatch(/null|NaN|0 orders|\b0 test/);
      expect(text()).toContain("Not read yet");
    }
  });

  it("orders with no status get their own part, drawn only when there are some", () => {
    show();
    expect(text()).not.toContain("Status not known");
    h.summary = { data: summary({ totals: [totals({ statusUnknown: part(1, 400), valueMinor: 10400 })] }), isError: false, refetch: vi.fn() };
    h.list = listOf([row({ type: "prepaid", payment: "status_unknown" })]);
    show();
    expect(text()).toContain("Status not known: INR 4.00 · 1 order.");
    expect(container.querySelector('[data-order-id="r1"]')!.textContent).toContain("Status not known");
  });

  it("a store list that could not be read hides no tool: the cash-on-delivery read decides", () => {
    h.codStore = { store: null, pick: vi.fn() };
    h.held = held(["a"]);
    show();
    expect(text()).toContain("1 cash-on-delivery order is on hold.");
    h.search = "tab=cod";
    show();
    expect(text()).toContain("Cash-on-delivery settings");
    expect(text()).toContain("Confirmed by the shopper");
  });

  it("the last store's or window's page lends no figure and no WhatsApp state while the next one loads", () => {
    h.search = "tab=cod";
    h.page = { ...off, data: { ...off.data, report: { days: 30, received: 9, confirmed: 7, cancelled: { total: 1, afterDecline: 0 }, prepaid: { orders: 1 } } }, isPlaceholderData: true };
    show();
    expect(text()).not.toContain("Connect WhatsApp");
    expect(text()).not.toContain("on WhatsApp or by paying online");
    expect(text()).toContain("Cash-on-delivery settings");
  });

  it("On hold is drawn whenever something is held, WhatsApp or not", () => {
    h.search = "tab=cod";
    h.page = off;
    show();
    expect(text()).not.toContain("not shipped until you decide");
    h.held = held(["a"]);
    show();
    expect(container.querySelector('section[aria-label="On hold"]')).not.toBeNull();
  });

  it("a failed on-hold read is said on the All tab, with one store too", () => {
    const refetch = vi.fn();
    h.held = { data: undefined, isError: true, refetch };
    show();
    expect(text()).toContain("Couldn't check your store for held orders.");
    act(() => [...container.querySelectorAll('[role="status"] button')].find((b) => b.textContent === "Try again")!.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(refetch).toHaveBeenCalled();
  });

  it("an order switched to paid and still held can be released from the All and Prepaid rows", () => {
    const still = { ...codRow, holdNote: { state: "held", why: "Held: paid after a decline" } };
    for (const tab of ["", "tab=prepaid"]) {
      h.search = tab;
      h.list = listOf([row({ type: "prepaid", payment: "paid_online_was_cod", cod: still as never })]);
      show();
      const r = container.querySelector('[data-order-id="r1"]')!;
      expect(r.textContent).toContain("Release hold");
      expect(r.textContent).toContain("Held: paid after a decline");
    }
  });

  it("a linked order that On hold draws is not drawn again in its own card", () => {
    h.search = "tab=cod&order=w9";
    h.held = held(["w9"]);
    h.list = listOf([row()]);
    h.linked = { data: { row: row({ id: "w9", number: "#W9" }), codUnavailable: false }, isError: false, refetch: vi.fn() };
    show();
    expect(container.querySelector('[aria-label="The order from your link"]')).toBeNull();
    expect(container.querySelectorAll('[data-order-id="w9"]')).toHaveLength(1);
  });

  it("a later `to` is held to today in the business zone before `from` is moved", () => {
    const now = new Date("2026-12-23T20:00:00Z"); // already the 24th in India
    const w = clampOrdersWindow({ from: "2026-01-01", to: "2028-01-01", days: 731, prevFrom: "2024-01-01", prevTo: "2025-12-31" }, "Asia/Kolkata", now);
    expect(w).toEqual({ from: "2026-01-01", to: "2026-12-24", days: 358, prevFrom: null, prevTo: null });
  });

  it("a pay-online link survives a look at the Amazon chip", async () => {
    h.search = "tab=cod";
    h.list = listOf([row({ cod: codRow as never })]);
    show();
    act(() => btn("Send pay-online link")!.click());
    await act(async () => { [...document.body.querySelectorAll('[role="alertdialog"] button')].find((b) => b.textContent === "Make link")!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    expect(text()).toContain("https://pay.example/x");
    h.search = "tab=cod&channel=amazon";
    show();
    h.search = "tab=cod";
    show();
    expect(text()).toContain("https://pay.example/x");
  });

  const type = (el: HTMLInputElement, v: string) => act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const cost = () => container.querySelector<HTMLInputElement>("#cod-cost")!;

  it("a missing route is an ordinary failed read with a retry: there is no older page", () => {
    h.summary = { data: undefined, isError: true, error: { status: 404, message: "Route not found" }, refetch: vi.fn() };
    show();
    expect(text()).toContain("your orders");
    expect(btn("Try again")).toBeDefined();
    expect(container.querySelector('[data-cod-orders="ready"]')).toBeNull();
    expect(container.querySelector('[data-orders="ready"]')).not.toBeNull();
  });

  it("what was typed for one store's settings is never carried to another", () => {
    h.search = "tab=cod";
    show();
    type(cost(), "120");
    h.codStore = { store: { merchantId: "m2", platform: "shopify" }, merchantId: "m2", pick: vi.fn() };
    show();
    expect(cost().value).toBe("");
  });

  const refused = (code: string) => [{ name: "Table Story", id: "m1", current: true, q: { isError: true, error: { code }, refetch: vi.fn() } }];
  it("only a store that is not Shopify holds nothing; without WhatsApp the holds are said as unchecked, with no retry", () => {
    h.byStore = refused("NOT_SHOPIFY_STORE");
    show();
    expect(text()).not.toContain("held orders");
    expect(text()).not.toContain("Held orders");
    h.byStore = refused("WHATSAPP_UNAVAILABLE");
    show();
    expect(text()).toContain("Held orders for Table Story can't be checked while WhatsApp isn't available.");
    expect(text()).not.toContain("Couldn't check");
    expect(btn("Try again")).toBeUndefined();
  });

  it("a webhook store's last sync is said calmly, and a missing grant as missing access", () => {
    h.summary = { data: summary({ partial: [{ channel: "woocommerce", label: "WooCommerce", name: "Walk Club", checkedAt: "2026-12-20T00:00:00Z", newerArriveAsSent: true }], notRead: [{ channel: "shopify", label: "Shopify", name: "Table Story", reason: "no_access" }] }), isError: false, refetch: vi.fn() };
    show();
    expect(text()).toContain("WooCommerce orders from Walk Club were last fully checked on day:2026-12-20. Newer ones are added as the store sends them.");
    expect(text()).toContain("Table Story (Shopify) hasn't given Peakhour access to its orders");
  });

  it("a tab's count and its rows reconcile: the cancelled ones listed are said", () => {
    h.summary = { data: summary({ counts: { orders: 4, prepaid: 2, cod: 2, cancelled: 3, test: 0, testPrepaid: 0, testCod: 0, cancelledPrepaid: 1, cancelledCod: 2 } }), isError: false, refetch: vi.fn() };
    show();
    expect(text()).toContain("also lists 3 cancelled, not counted");
    h.search = "tab=prepaid";
    show();
    expect(text()).toContain("also lists 1 cancelled, not counted");
    h.search = "tab=cod";
    show();
    expect(text()).toContain("also lists 2 cancelled, not counted");
  });
});
