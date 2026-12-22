// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import type { CodOrderRow, CodOrdersPage } from "@/lib/api/commerce-cod-orders";

const h = vi.hoisted(() => ({
  params: new URLSearchParams(),
  zone: "UTC",
  bizZone: null as string | null,
  zoneRead: null as null | "pending" | "error",
  askedDays: [] as unknown[],
  access: { known: true, canDecide: true, canAct: true },
  page: {} as { data?: unknown; isPending?: boolean; isError?: boolean; error?: unknown; refetch: () => void },
  onHold: {} as { data?: unknown; isPending?: boolean; isError?: boolean; refetch: () => void },
  tables: {} as Record<string, { data?: unknown; isPending?: boolean; isError?: boolean; hasNextPage?: boolean; fetchNextPage?: () => void; refetch: () => void }>,
  writes: {} as { data?: unknown; isPending?: boolean; isError?: boolean; refetch: () => void },
  action: { mutate: vi.fn(), isPending: false },
  link: { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false },
  save: { mutate: vi.fn(), isPending: false },
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/hooks/use-can-decide-prices", () => ({ useCommerceAccess: () => h.access }));
vi.mock("@/components/commerce/commerce-states", () => ({ CommerceGate: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@/components/commerce/store-required", () => ({ StoreRequired: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("next/navigation", () => ({ useSearchParams: () => h.params }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ user: { preferences: { timezone: h.zone } }, business: { _id: "b1" } }) }));
vi.mock("@tanstack/react-query", () => ({ useQuery: () => h.zoneRead === "pending" ? { isPending: true, isError: false, data: undefined, refetch: vi.fn() } : h.zoneRead === "error" ? { isPending: false, isError: true, data: undefined, refetch: vi.fn() } : ({ data: h.bizZone ? { hoursTimeZone: null, businessTimeZone: h.bizZone } : undefined }) }));
vi.mock("@/hooks/use-commerce-cod-orders", () => ({
  useCodOrdersPage: (win: unknown) => { h.askedDays.push(win); return h.page; },
  useCodOnHold: () => h.onHold,
  useCodOrdersTable: (f: string | null) => h.tables[f ?? ""] ?? { isPending: true, refetch: vi.fn() },
  useCodWritesStatus: () => h.writes,
  useCodOrderAction: () => h.action,
  useMakePayOnlineLink: () => h.link,
  useSaveCodSettings: () => h.save,
}));

const { CodOrdersPage } = await import("./cod-orders-page");

const pages = (rows: CodOrderRow[]) => ({ pages: [{ rows, nextCursor: null }] });
const row = (o: Partial<CodOrderRow> = {}): CodOrderRow => ({
  id: "o1", label: "#1042", adminUrl: null, total: { amount: "1499", currency: "INR" }, placedAt: "2026-12-10T10:00:00Z", status: { kind: "on_hold" },
  actions: { releaseHold: true, cancel: true, sendPayOnlineLink: true }, payOnlineQuote: { pct: 5, amountDue: "1424.05", currency: "INR" }, payOnlineQuoteWhy: null, holdNote: { state: "held", why: "Shopper declined" }, customerName: "Asha", ...o,
});
const page = (o: Partial<CodOrdersPage> = {}): CodOrdersPage => ({
  connected: true, whatsapp: { state: "live" }, table: { filters: ["waiting", "declined", "all"] }, report: { days: 30, received: 40, allOrders: 100, confirmed: 25, cancelled: { total: 4, afterDecline: 3 }, prepaid: { orders: 6, collected: { amount: 11200, currency: "INR", atLeast: false } } }, failed: {}, ...o,
});

let container: HTMLDivElement;
let root: Root;
const show = () => act(() => root.render(<CodOrdersPage />));
const btn = (t: string) => [...document.body.querySelectorAll("button")].find((b) => b.textContent?.includes(t)) as HTMLButtonElement | undefined;

beforeEach(() => {
  h.access = { known: true, canDecide: true, canAct: true };
  h.page = { data: page(), refetch: vi.fn() };
  h.onHold = { data: { connected: true, rows: [row()], atLeast: false }, refetch: vi.fn() };
  // Recent carries rows with actions too: a held order that was confirmed (Release hold) and a waiting one (pay-online link only)
  h.tables = { all: { data: pages([row({ id: "o2", label: "#1043", status: { kind: "confirmed", how: "whatsapp" }, actions: { releaseHold: true, cancel: false, sendPayOnlineLink: false } }), row({ id: "o4", label: "#1045", status: { kind: "waiting", worthChecking: null }, actions: { releaseHold: false, cancel: false, sendPayOnlineLink: true } })]), refetch: vi.fn() } };
  h.writes = { data: { state: "on", message: null, rtoCostPerParcel: 90, currency: "INR", askToConfirm: true, holdRisky: true, offerPayOnline: false, payOnlinePct: 10 }, refetch: vi.fn() };
  h.askedDays = [];
  h.params = new URLSearchParams();
  h.zone = "UTC";
  h.bizZone = null;
  h.zoneRead = null;
  h.action.mutate = vi.fn();
  h.link.mutate = vi.fn();
  h.save.mutate = vi.fn();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });

describe("Commerce > Orders (cash on delivery)", () => {
  it("draws the four tiles, the held order with its three buttons, the recent table and the settings", () => {
    show();
    const t = container.textContent ?? "";
    for (const w of ["Cash-on-delivery orders", "Confirmed by the shopper", "Cancelled before shipping", "Switched to paying online", "On hold", "Recent cash-on-delivery orders", "#1042", "#1043"]) expect(t).toContain(w);
    for (const b of ["Release hold", "Send pay-online link", "Cancel order…"]) expect(btn(b)).toBeTruthy();
    expect((container.querySelector("#cod-cost") as HTMLInputElement).value).toBe("90");
  });

  it("a figure the api could not read says so, never 0", () => {
    h.page = { data: page({ report: null }), refetch: vi.fn() };
    show();
    expect(container.textContent).toContain("Couldn't be read just now");
  });

  it("WhatsApp not connected shows the empty state with the way to connect, and keeps the orders", () => {
    h.page = { data: page({ whatsapp: { state: "not_connected" }, table: { filters: ["cod", "attention"] } }), refetch: vi.fn() };
    h.tables = { cod: { data: pages([row({ id: "o3", label: "#1044", actions: { releaseHold: false, cancel: false, sendPayOnlineLink: false } })]), refetch: vi.fn() } };
    show();
    expect(container.textContent).toContain("Connect WhatsApp to confirm cash-on-delivery orders");
    expect(container.querySelector('a[href="/dashboard/integrations"]')).toBeTruthy();
    expect(container.textContent).toContain("#1044");
    expect(container.querySelector('[aria-label="On hold"]')).toBeNull();
  });

  it("Recent is a table (Order, Amount, Placed, Status); each row offers the buttons the api flags for it, so nothing held is out of reach", () => {
    show();
    const recent = container.querySelector('[aria-label="Recent cash-on-delivery orders"]')!;
    expect([...recent.querySelectorAll("th")].map((c) => c.textContent)).toEqual(["Order", "Amount", "Placed", "Status"]);
    const names = [...recent.querySelectorAll("button")].map((b) => b.textContent);
    expect(names).toContain("Send pay-online link");
    expect(names).toContain("Release hold");
    // row #1043 carries releaseHold only, so the one Cancel in Recent is not drawn
    expect(names).not.toContain("Cancel order…");
    expect(recent.textContent).toContain("Confirmed");
    expect(recent.textContent).toContain("Waiting for a reply");
  });

  it("Show more follows the api's cursor", () => {
    const next = vi.fn();
    h.tables.all = { ...h.tables.all!, hasNextPage: true, fetchNextPage: next };
    show();
    act(() => btn("Show more")!.click());
    expect(next).toHaveBeenCalled();
  });

  it("a failed refresh keeps what was read and says so; it does not blank the page", () => {
    h.page = { data: page(), isError: true, refetch: vi.fn() };
    show();
    expect(container.textContent).toContain("Couldn't refresh your orders");
    expect(btn("Save")).toBeTruthy();
  });

  it("WhatsApp not offered is an explanation, not an error", () => {
    h.page = { isError: true, error: { code: "WHATSAPP_UNAVAILABLE" }, refetch: vi.fn() } as never;
    show();
    expect(container.textContent).toContain("Not available in your country yet");
    expect(container.textContent).not.toContain("Try again");
  });

  it("a store that is not connected to a business is an empty state", () => {
    h.page = { data: page({ connected: false }), refetch: vi.fn() };
    show();
    expect(container.textContent).toContain("Your store isn't connected");
  });

  it("an editor may release a hold but not cancel or make a link", () => {
    h.access = { known: true, canDecide: false, canAct: true };
    show();
    expect(btn("Release hold")!.disabled).toBe(false);
    expect(btn("Cancel order…")!.disabled).toBe(true);
  });

  it("saving sends only the field that changed", () => {
    show();
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    const input = container.querySelector("#cod-cost") as HTMLInputElement;
    act(() => { set.call(input, "120"); input.dispatchEvent(new Event("input", { bubbles: true })); });
    act(() => btn("Save")!.click());
    expect(h.save.mutate).toHaveBeenCalledWith({ rtoCostPerParcel: 120 }, expect.anything());
  });

  it("Cancel order asks first, and only the confirm sends it", () => {
    show();
    act(() => btn("Cancel order…")!.click());
    expect(h.action.mutate).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("This can't be undone");
    act(() => (document.body.querySelector('[role="alertdialog"]') ? [...document.body.querySelectorAll('[role="alertdialog"] button')].find((b) => b.textContent === "Cancel order")! : btn("Cancel order…")!).dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(h.action.mutate).toHaveBeenCalledWith({ id: "o1", notifyCustomer: false }, expect.anything());
  });

  it("a member (not owner or admin) sees the money buttons off and the reason, and the settings form locked", () => {
    h.access = { known: true, canDecide: false, canAct: false };
    show();
    for (const b of ["Release hold", "Send pay-online link"]) expect(btn(b)!.disabled).toBe(true);
    expect(container.textContent).toContain("Only an editor, admin or owner can do this.");
    expect((container.querySelector("#cod-cost") as HTMLInputElement).disabled).toBe(true);
    expect(btn("Save")!.disabled).toBe(true);
  });

  it("a bad return cost is refused on the page and nothing is sent", () => {
    show();
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    const input = container.querySelector("#cod-cost") as HTMLInputElement;
    act(() => { set.call(input, "-4"); input.dispatchEvent(new Event("input", { bubbles: true })); });
    act(() => btn("Save")!.click());
    expect(container.textContent).toContain("Enter the cost as a number");
    expect(h.save.mutate).not.toHaveBeenCalled();
  });

  it("a failed read is Try again, not an empty page", () => {
    h.page = { isError: true, refetch: vi.fn() };
    show();
    expect(container.textContent).toContain("Try again");
  });
  it("no window in the URL asks for the 30-day Commerce window; a preset asks for its days", () => {
    show();
    expect(h.askedDays).toContain(30);
    h.params = new URLSearchParams("window=90d");
    show();
    expect(h.askedDays).toContain(90);
  });
  it("a custom window asks the api for the two dates, not a number of days, and the tiles say the dates", () => {
    h.params = new URLSearchParams("window=custom&from=2026-12-01&to=2026-12-10");
    h.page = { data: page({ report: { days: 10, received: 40, allOrders: 100, confirmed: 25, cancelled: { total: 4, afterDecline: 3 }, prepaid: { orders: 6 } } }), refetch: vi.fn() };
    show();
    expect(h.askedDays).toContainEqual({ from: "2026-12-01", to: "2026-12-10" });
    expect(container.textContent).toContain("2026-12-01 to 2026-12-10");
    expect(container.textContent).not.toContain("last 30 days");
  });
  it("the tile captions say what the api read (report.days), not what was asked", () => {
    h.page = { data: page({ report: { days: 28, received: 40, allOrders: 100, confirmed: 25, cancelled: { total: 4, afterDecline: 3 }, prepaid: { orders: 6 } } }), refetch: vi.fn() };
    show();
    expect(container.textContent).toContain("last 28 days");
  });
  it("an older api whose status carries neither new switch: the switches are not drawn, and nothing about them is sent", () => {
    h.writes = { data: { state: "on", message: null, rtoCostPerParcel: 90, currency: "INR", askToConfirm: true }, refetch: vi.fn() };
    show();
    expect(container.querySelector("#cod-ask")).toBeTruthy();
    expect(container.querySelector("#cod-hold")).toBeNull();
    expect(container.querySelector("#cod-pay")).toBeNull();
  });
  it("after a save the form shows what the api answered (the cost it rounded), and the next press compares with that", () => {
    show();
    const input = container.querySelector("#cod-cost") as HTMLInputElement;
    act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "120.456"); input.dispatchEvent(new Event("input", { bubbles: true })); });
    act(() => btn("Save")!.click());
    const opts = h.save.mutate.mock.calls[0]![1] as { onSuccess: (s: unknown) => void };
    act(() => opts.onSuccess({ state: "on", message: null, rtoCostPerParcel: 120.46, currency: "INR", askToConfirm: true, holdRisky: false, offerPayOnline: true, payOnlinePct: 10 }));
    expect((container.querySelector("#cod-cost") as HTMLInputElement).value).toBe("120.46");
    expect(container.querySelector("#cod-hold")!.getAttribute("aria-checked")).toBe("false");
    expect(container.querySelector("#cod-pay")!.getAttribute("aria-checked")).toBe("true");
    // nothing differs from what was saved now
    act(() => btn("Save")!.click());
    expect(h.save.mutate).toHaveBeenCalledTimes(1);
  });
  it("Recent rows: Open in your store whenever there is an address, and the Release hold and Cancel buttons the api flags", () => {
    h.onHold = { data: { connected: true, rows: [], atLeast: false }, refetch: vi.fn() };
    h.tables = { all: { data: pages([row({ id: "o9", label: "#1099", adminUrl: "https://admin.example/orders/9", status: { kind: "waiting", worthChecking: null }, actions: { releaseHold: true, cancel: true, sendPayOnlineLink: false } }), row({ id: "o8", label: "#1098", adminUrl: "https://admin.example/orders/8", status: { kind: "shipped" }, actions: { releaseHold: false, cancel: false, sendPayOnlineLink: false } })]), refetch: vi.fn() } };
    show();
    const links = [...container.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(links).toContain("https://admin.example/orders/9");
    expect(links).toContain("https://admin.example/orders/8");
    expect(btn("Release hold")).toBeTruthy();
    expect(btn("Cancel order…")).toBeTruthy();
  });
  it("a window change keeps the settings form and what was typed in it (the previous page stays on screen)", () => {
    show();
    const input = () => container.querySelector("#cod-cost") as HTMLInputElement;
    act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input(), "77"); input().dispatchEvent(new Event("input", { bubbles: true })); });
    h.params = new URLSearchParams("window=90d");
    show();
    expect(input().value).toBe("77");
    expect(h.askedDays).toContain(90);
  });
  it("a custom range the api refuses is said in the tiles only: the rest of the page stays", () => {
    h.params = new URLSearchParams("window=custom&from=2026-12-01&to=2026-12-10");
    show();
    h.page = { isError: true, error: new Error("from not in the future"), refetch: vi.fn() };
    show();
    const t = container.textContent ?? "";
    expect(t).toContain("That range couldn't be read: from not in the future");
    expect(t).toContain("On hold");
    expect(t).toContain("Cash-on-delivery settings");
    expect(t).not.toContain("Try again");
  });
  it("when the api read fewer days than asked, the caption says what it read", () => {
    h.params = new URLSearchParams("window=custom&from=2026-12-01&to=2026-12-10");
    h.page = { data: page({ report: { days: 7, received: 40, allOrders: 100, confirmed: 25, cancelled: { total: 4, afterDecline: 3 }, prepaid: { orders: 6 } } }), refetch: vi.fn() };
    show();
    expect(container.textContent).toContain("last 7 days");
    expect(container.textContent).not.toContain("2026-12-01 to 2026-12-10");
  });
  it("the prepaid tile has no 'after the pay-online link' line when the store measures none", () => {
    h.page = { data: page({ report: { days: 30, received: 40, allOrders: 100, confirmed: 25, cancelled: { total: 4, afterDecline: 3 }, prepaid: null } }), refetch: vi.fn() };
    show();
    expect(container.textContent).toContain("Not measured for this store");
    expect(container.textContent).not.toContain("after the pay-online link");
  });
  it("Recent shows the hold reason of a held row; On hold shows each row's status and placed date", () => {
    h.onHold = { data: { connected: true, rows: [row({ id: "oh", label: "#1111", status: { kind: "waiting", worthChecking: null }, holdWhy: "Waiting", placedAt: new Date().toISOString() })], atLeast: false }, refetch: vi.fn() };
    h.tables = { all: { data: pages([row({ id: "o7", label: "#1077", holdNote: { state: "held", why: "Held until the shopper answers" } }), row({ id: "o6", label: "#1076", holdNote: { state: "released", why: "Hold released" } })]), refetch: vi.fn() } };
    show();
    const hold = container.querySelector('[aria-label="On hold"]')!.textContent ?? "";
    expect(hold).toContain("Waiting for a reply");
    expect(hold).toContain("today");
    const recent = container.querySelector('[aria-label="Recent cash-on-delivery orders"]')!.textContent ?? "";
    expect(recent).toContain("Held until the shopper answers");
    expect(recent).not.toContain("Hold released");
  });
  it("a custom range's `to` stops at today in the person's zone (Kiritimati is a day ahead of UTC)", () => {
    h.zone = "Pacific/Kiritimati";
    h.params = new URLSearchParams("window=custom&from=2026-12-01&to=2999-01-01");
    show();
    const asked = h.askedDays.at(-1) as { from: string; to: string };
    expect(asked.from).toBe("2026-12-01");
    expect(asked.to <= new Date(Date.now() + 86_400_000 * 1.5).toISOString().slice(0, 10)).toBe(true);
  });
  it("the business's zone, not the person's, decides today: person in UTC, business in Kiritimati (a day ahead)", () => {
    h.zone = "UTC";
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-21T12:00:00Z")); // UTC is Dec 21, Kiritimati already Dec 22
    h.bizZone = "Pacific/Kiritimati";
    h.params = new URLSearchParams("window=custom&from=2026-12-01&to=2999-01-01");
    show();
    const asked = h.askedDays.at(-1) as { to: string };
    const bizToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Pacific/Kiritimati" }).format(new Date());
    vi.useRealTimers();
    expect(asked.to).toBe(bizToday);
    expect(asked.to).toBe("2026-12-22");
  });
  it("★no window is built and no orders are read while the business zone is still being read", () => {
    h.zoneRead = "pending";
    show();
    expect(h.askedDays).toEqual([]);
    expect(document.body.querySelector('[data-cod-orders="ready"]')).toBeNull();
    expect(document.body.querySelector('[role="status"]')).not.toBeNull();
  });

  it("★a zone that could not be read is an error with a retry, and still no orders are read on a guessed 'today'", () => {
    h.zoneRead = "error";
    show();
    expect(h.askedDays).toEqual([]);
    expect(document.body.textContent).toContain("your business time zone");
    expect(btn("Try again") ?? btn("Retry")).toBeTruthy();
  });

  it("while the business has no zone the browser's zone stands in (nobody has a personal zone)", () => {
    h.zone = "Pacific/Kiritimati"; // an old personal preference: ignored
    h.bizZone = null;
    h.params = new URLSearchParams("window=custom&from=2026-12-01&to=2999-01-01");
    show();
    const asked = h.askedDays.at(-1) as { to: string };
    expect(asked.to).toBe(new Intl.DateTimeFormat("en-CA", { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }).format(new Date()));
  });
  it("product names show on a held order and in the recent table", () => {
    h.onHold = { data: { connected: true, rows: [row({ items: "Linen shirt +2 more" })], atLeast: false }, refetch: vi.fn() };
    h.tables = { ...h.tables, all: { data: pages([row({ id: "o2", label: "#1043", items: "Tote bag" })]), refetch: vi.fn() } };
    show();
    const t = container.textContent ?? "";
    expect(t).toContain("Linen shirt +2 more");
    expect(t).toContain("Tote bag");
  });
  it("Cancelling a held order the shopper paid online says the shopper is refunded to how they paid; an unpaid one does not", () => {
    h.onHold = { data: { connected: true, rows: [row({ status: { kind: "confirmed", how: "paid_online" } })], atLeast: false }, refetch: vi.fn() };
    show();
    act(() => btn("Cancel order…")!.click());
    expect(document.body.textContent).toContain("The shopper is refunded to how they paid");
  });
  it("an unpaid held order's Cancel confirm says nothing about a refund", () => {
    show();
    act(() => btn("Cancel order…")!.click());
    expect(document.body.textContent).not.toContain("refunded");
  });
  it("Cancel has the Inbox's Email-the-customer choice: off by default (nobody told), ticked says Shopify emails and sends notifyCustomer", () => {
    show();
    act(() => btn("Cancel order…")!.click());
    const box = document.body.querySelector('[role="alertdialog"] input[type="checkbox"]') as HTMLInputElement;
    expect(box).toBeTruthy();
    expect(box.checked).toBe(false);
    expect(document.body.textContent).toContain("Email the customer that it was cancelled");
    expect(document.body.textContent).toContain("The customer is not emailed");
    act(() => box.click());
    expect(document.body.textContent).toContain("Shopify emails the customer that the order was cancelled");
    act(() => [...document.body.querySelectorAll('[role="alertdialog"] button')].find((b) => b.textContent === "Cancel order")!.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(h.action.mutate).toHaveBeenCalledWith({ id: "o1", notifyCustomer: true }, expect.anything());
  });
  it("Cancel is offered on a held order that is only waiting for a reply, and says the customer is not emailed unless ticked", () => {
    h.onHold = { data: { connected: true, rows: [row({ status: { kind: "waiting", worthChecking: null }, holdWhy: "Waiting for the shopper to confirm" })], atLeast: false }, refetch: vi.fn() };
    show();
    act(() => btn("Cancel order…")!.click());
    expect(document.body.textContent).toContain("is not emailed");
  });

  it("the tiles say their figures: share of all orders, share confirmed, and the money that came in online", () => {
    show();
    const t = container.textContent ?? "";
    expect(t).toContain("40% of 100 orders · last 30 days");
    expect(t).toContain("63% · on WhatsApp or by paying online");
    expect(t).toContain("no parcel sent out and back");
    expect(t).toMatch(/11,200\.00 · after the pay-online link/);
  });

  it("a total the api could not count is not drawn as a share", () => {
    h.page = { data: page({ report: { days: 30, received: 40, allOrders: null, confirmed: 0, cancelled: { total: 0, afterDecline: 0 }, prepaid: { orders: 0 } } }), refetch: vi.fn() };
    show();
    const t = container.textContent ?? "";
    expect(t).not.toMatch(/\d+% of \d+ orders/);
    expect(t).toContain("last 30 days");
    expect(t).toContain("after the pay-online link");
  });

  it("an On hold row says why it is held, and Open chat appears only when the shopper asked something and there is a chat", () => {
    h.onHold = { data: { connected: true, atLeast: false, rows: [
      row({ id: "a", label: "#1", holdWhy: "No reply yet. This shopper didn't reply to 2 of 3 recent cash-on-delivery orders", status: { kind: "waiting", worthChecking: null }, actions: { releaseHold: true, cancel: false, sendPayOnlineLink: true } }),
      row({ id: "b", label: "#2", holdWhy: "Wants a new delivery address", request: { title: "Wants a new delivery address" }, conversationId: "whatsapp:1:c", status: { kind: "waiting", worthChecking: null }, actions: { releaseHold: true, cancel: false, sendPayOnlineLink: false } }),
      row({ id: "c", label: "#3", holdWhy: "Waiting", conversationId: "whatsapp:1:d", status: { kind: "waiting", worthChecking: null }, actions: { releaseHold: true, cancel: false, sendPayOnlineLink: false } }),
    ] }, refetch: vi.fn() };
    show();
    const hold = container.querySelector('[aria-label="On hold"]')!;
    expect(hold.textContent).toContain("3 · not shipped until you decide or the shopper confirms");
    expect(hold.textContent).toContain("No reply yet. This shopper didn't reply to 2 of 3");
    const chats = [...hold.querySelectorAll("a")].filter((a) => a.textContent === "Open chat");
    expect(chats.map((a) => a.getAttribute("href"))).toEqual(["/dashboard/inbox?tab=conversations&thread=whatsapp%3A1%3Ac"]);
    // no Cancel on an order the api did not offer it for
    expect([...hold.querySelectorAll("button")].map((b) => b.textContent)).not.toContain("Cancel order…");
  });

  it("nothing on hold says what waits there, without claiming every order was settled", () => {
    h.onHold = { data: { connected: true, rows: [], atLeast: false }, refetch: vi.fn() };
    show();
    const hold = container.querySelector('[aria-label="On hold"]')!;
    expect(hold.textContent).toContain("Nothing on hold");
    expect(hold.textContent).toContain("wait here until you decide");
  });

  it("the three switches are the settings; saving sends only the ones that changed", () => {
    show();
    for (const id of ["cod-ask", "cod-hold", "cod-pay"]) expect(container.querySelector(`#${id}`)).toBeTruthy();
    expect(container.textContent).toContain("Hold risky orders until confirmed");
    expect(container.textContent).toContain("Offer to pay online instead");
    expect(container.textContent).toContain("The shopper gets 10% off if they pay online.");
    expect(container.textContent).toContain("Message fees are billed by Meta");
    act(() => (container.querySelector("#cod-hold") as HTMLButtonElement).click());
    act(() => (container.querySelector("#cod-pay") as HTMLButtonElement).click());
    act(() => btn("Save")!.click());
    expect(h.save.mutate).toHaveBeenCalledWith({ holdRisky: false, offerPayOnline: true }, expect.anything());
  });

  it("an older api that does not send the new switches: they are not drawn (nothing to read, nothing to send)", () => {
    h.writes = { data: { state: "on", message: null, rtoCostPerParcel: null, currency: "INR", askToConfirm: true }, refetch: vi.fn() };
    show();
    expect(container.querySelector("#cod-hold")).toBeNull();
    expect(container.querySelector("#cod-pay")).toBeNull();
  });
});
