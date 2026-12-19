// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import type { CodOrderRow, CodOrdersPage } from "@/lib/api/commerce-cod-orders";

const h = vi.hoisted(() => ({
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
vi.mock("@/hooks/use-commerce-cod-orders", () => ({
  useCodOrdersPage: () => h.page,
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
  connected: true, whatsapp: { state: "live" }, table: { filters: ["waiting", "declined", "all"] }, report: { days: 28, received: 40, confirmed: 25, cancelled: { total: 4, afterDecline: 3 }, prepaid: { orders: 6 } }, failed: {}, ...o,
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
  h.writes = { data: { state: "on", message: null, rtoCostPerParcel: 90, currency: "INR", askToConfirm: true }, refetch: vi.fn() };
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
    for (const w of ["Cash-on-delivery orders", "Confirmed", "Cancelled before shipping", "Switched to paying online", "On hold", "Recent cash-on-delivery orders", "#1042", "#1043"]) expect(t).toContain(w);
    for (const b of ["Release hold", "Send pay-online link", "Cancel order"]) expect(btn(b)).toBeTruthy();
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
    expect(container.textContent).toContain("WhatsApp isn't connected");
    expect(container.querySelector('a[href="/dashboard/integrations"]')).toBeTruthy();
    expect(container.textContent).toContain("#1044");
    expect(container.querySelector('[aria-label="On hold"]')).toBeNull();
  });

  it("the buttons the api offers show in Recent too", () => {
    show();
    const recent = container.querySelector('[aria-label="Recent cash-on-delivery orders"]')!;
    const names = [...recent.querySelectorAll("button")].map((b) => b.textContent);
    expect(names).toContain("Release hold");
    expect(names).toContain("Send pay-online link");
    expect(names).not.toContain("Cancel order");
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
    expect(container.textContent).toContain("Save settings");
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
    expect(btn("Cancel order")!.disabled).toBe(true);
  });

  it("saving sends only the field that changed", () => {
    show();
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    const input = container.querySelector("#cod-cost") as HTMLInputElement;
    act(() => { set.call(input, "120"); input.dispatchEvent(new Event("input", { bubbles: true })); });
    act(() => btn("Save settings")!.click());
    expect(h.save.mutate).toHaveBeenCalledWith({ rtoCostPerParcel: 120 }, expect.anything());
  });

  it("Cancel order asks first, and only the confirm sends it", () => {
    show();
    act(() => btn("Cancel order")!.click());
    expect(h.action.mutate).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("This can't be undone");
    act(() => (document.body.querySelector('[role="alertdialog"]') ? [...document.body.querySelectorAll('[role="alertdialog"] button')].find((b) => b.textContent === "Cancel order")! : btn("Cancel order")!).dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(h.action.mutate).toHaveBeenCalledWith({ id: "o1" }, expect.anything());
  });

  it("a member (not owner or admin) sees the money buttons off and the reason, and the settings form locked", () => {
    h.access = { known: true, canDecide: false, canAct: false };
    show();
    for (const b of ["Release hold", "Send pay-online link"]) expect(btn(b)!.disabled).toBe(true);
    expect(container.textContent).toContain("Only an editor, admin or owner can do this.");
    expect((container.querySelector("#cod-cost") as HTMLInputElement).disabled).toBe(true);
    expect(btn("Save settings")!.disabled).toBe(true);
  });

  it("a bad return cost is refused on the page and nothing is sent", () => {
    show();
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    const input = container.querySelector("#cod-cost") as HTMLInputElement;
    act(() => { set.call(input, "-4"); input.dispatchEvent(new Event("input", { bubbles: true })); });
    act(() => btn("Save settings")!.click());
    expect(container.textContent).toContain("Enter the cost as a number");
    expect(h.save.mutate).not.toHaveBeenCalled();
  });

  it("a failed read is Try again, not an empty page", () => {
    h.page = { isError: true, refetch: vi.fn() };
    show();
    expect(container.textContent).toContain("Try again");
  });
});
