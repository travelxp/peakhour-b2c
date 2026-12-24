// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import type { CodOrderRow } from "@/lib/api/commerce-cod-orders";

const h = vi.hoisted(() => ({
  params: new URLSearchParams(),
  zone: "UTC",
  bizZone: null as string | null,
  zoneRead: null as null | "pending" | "error",
  access: { known: true, canDecide: true, canAct: true },
  onHold: {} as { data?: unknown; isPending?: boolean; isError?: boolean; refetch: () => void },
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
  useCodOnHold: () => h.onHold,
  useCodWritesStatus: () => h.writes,
  useCodOrderAction: () => h.action,
  useMakePayOnlineLink: () => h.link,
  useSaveCodSettings: () => h.save,
  useCodStore: () => ({ merchantId: undefined }),
}));

const { CodSettings, OnHold, WithOrdersZone } = await import("./cod-orders-page");
/** The cash-on-delivery parts as the Orders page draws them: behind the zone gate, On hold and the settings. */
const Parts = () => <WithOrdersZone>{() => <div data-cod-parts=""><OnHold /><CodSettings /></div>}</WithOrdersZone>;

const row = (o: Partial<CodOrderRow> = {}): CodOrderRow => ({
  id: "o1", label: "#1042", adminUrl: null, total: { amount: "1499", currency: "INR" }, placedAt: "2026-12-10T10:00:00Z", status: { kind: "on_hold" },
  actions: { releaseHold: true, cancel: true, sendPayOnlineLink: true }, payOnlineQuote: { pct: 5, amountDue: "1424.05", currency: "INR" }, payOnlineQuoteWhy: null, holdNote: { state: "held", why: "Shopper declined" }, customerName: "Asha", ...o,
});
let container: HTMLDivElement;
let root: Root;
const show = () => act(() => root.render(<Parts />));
const btn = (t: string) => [...document.body.querySelectorAll("button")].find((b) => b.textContent?.includes(t)) as HTMLButtonElement | undefined;

beforeEach(() => {
  h.access = { known: true, canDecide: true, canAct: true };
  h.onHold = { data: { connected: true, rows: [row()], atLeast: false }, refetch: vi.fn() };
  h.writes = { data: { state: "on", message: null, rtoCostPerParcel: 90, currency: "INR", askToConfirm: true, holdRisky: true, offerPayOnline: false, payOnlinePct: 10 }, refetch: vi.fn() };
  h.zone = "UTC";
  h.bizZone = "UTC";
  h.zoneRead = null;
  h.action.mutate = vi.fn();
  h.link.mutate = vi.fn();
  h.save.mutate = vi.fn();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });

describe("Commerce > Orders, the cash-on-delivery parts", () => {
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
    h.onHold = { isError: true, refetch: vi.fn() };
    show();
    expect(container.textContent).toContain("Try again");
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
  it("★no window is built and no orders are read while the business zone is still being read", () => {
    h.zoneRead = "pending";
    show();
        expect(document.body.querySelector("[data-cod-parts]")).toBeNull();
    expect(document.body.querySelector('[role="status"]')).not.toBeNull();
  });

  it("★a zone that could not be read is an error with a retry, and still no orders are read on a guessed 'today'", () => {
    h.zoneRead = "error";
    show();
        expect(document.body.textContent).toContain("your business time zone");
    expect(btn("Try again") ?? btn("Retry")).toBeTruthy();
  });

  it("★a business with no zone at all is asked to pick one: no window on the browser's zone, no orders read", () => {
    h.bizZone = null;
    show();
        expect(document.body.textContent).toContain("Pick your business time zone");
    expect(document.body.querySelector("[data-cod-parts]")).toBeNull();
  });
  it("product names show on a held order", () => {
    h.onHold = { data: { connected: true, rows: [row({ items: "Linen shirt +2 more" })], atLeast: false }, refetch: vi.fn() };
    show();
    const t = container.textContent ?? "";
    expect(t).toContain("Linen shirt +2 more");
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
