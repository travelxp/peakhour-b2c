// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import type { PaymentFeeView } from "@/hooks/use-payment-fee";
import { parsePaymentFeeInput, PAYMENT_FEE_BAD } from "@/lib/commerce-settings-words";

const h = vi.hoisted(() => ({
  access: { known: true, canDecide: true, canAct: true },
  q: {} as Record<string, unknown>,
  save: {} as { mutate: ReturnType<typeof vi.fn>; isPending: boolean },
  business: { _id: "b1" } as { _id: string } | null,
  noStore: false,
  merchant: "m1" as string | undefined,
  zone: "Asia/Kolkata" as string | null,
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/hooks/use-can-decide-prices", () => ({ useCommerceAccess: () => h.access }));
vi.mock("@/hooks/use-payment-fee", () => ({ usePaymentFee: () => h.q, useSetPaymentFee: () => h.save }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatDateOrNull: (iso: string, o: Intl.DateTimeFormatOptions) => (h.zone ? new Intl.DateTimeFormat("en-US", { ...o, timeZone: h.zone }).format(new Date(iso)) : null) }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ merchantId: h.merchant }) }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: h.business }) }));
vi.mock("@/components/commerce/commerce-states", () => ({ isNoStore: () => h.noStore }));

const { PaymentFeeCard, setLine, exampleLine, FEE_OWNER_ONLY, FEE_SAVE_ERROR, FEE_READ_ERROR } = await import("./payment-fee-card");

const view = (over: Partial<PaymentFeeView> = {}): PaymentFeeView => ({ applies: true, reason: null, paymentFeePct: 2, unsetLabel: "before payment fees", ...over });

let container: HTMLDivElement;
let root: Root;
const show = () => act(() => root.render(<PaymentFeeCard />));
const btn = (label: string) => [...container.querySelectorAll("button")].find((b) => b.textContent?.includes(label)) as HTMLButtonElement | undefined;
const input = () => container.querySelector("input") as HTMLInputElement;
const type = (value: string) => {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  act(() => {
    set.call(input(), value);
    input().dispatchEvent(new Event("input", { bubbles: true }));
  });
};

beforeEach(() => {
  h.access = { known: true, canDecide: true, canAct: true };
  h.business = { _id: "b1" };
  h.noStore = false;
  h.merchant = "m1";
  h.zone = "Asia/Kolkata";
  h.q = { data: view(), isPending: false, error: null, refetch: vi.fn() };
  h.save = { mutate: vi.fn(), isPending: false };
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });

describe("parsePaymentFeeInput: 0 to 10, 2 decimals (mutant: widen the range or the decimals and this fails)", () => {
  it("accepts the edges and a percent sign", () => {
    expect(parsePaymentFeeInput("0")).toEqual({ ok: true, value: 0 });
    expect(parsePaymentFeeInput("10")).toEqual({ ok: true, value: 10 });
    expect(parsePaymentFeeInput("2.5 %")).toEqual({ ok: true, value: 2.5 });
  });
  it("refuses empty, text, over 10, negative and 3 decimals", () => {
    for (const bad of ["", "  ", "abc", "10.01", "11", "-1", "2.999"]) expect(parsePaymentFeeInput(bad)).toEqual({ ok: false, error: PAYMENT_FEE_BAD });
  });
});

describe("Payment fee card", () => {
  it("has the anchor id payment-fee and sits as a section the Offer results link can target", () => {
    show();
    expect(container.querySelector("section#payment-fee")).not.toBeNull();
  });

  it("set: shows the fee in the field and the Set pill", () => {
    show();
    expect(input().value).toBe("2");
    expect(container.textContent).toContain("Set");
    expect(btn("Clear")).toBeDefined();
  });

  it("not set: an EMPTY field, never 0%, and the words say Before payment fees", () => {
    h.q = { ...h.q, data: view({ paymentFeePct: null }) };
    show();
    expect(input().value).toBe("");
    expect(container.textContent).toContain("Not set");
    expect(container.textContent).toContain("Before payment fees until you set it");
    expect(container.textContent).not.toContain("0 %");
    expect(btn("Clear")).toBeUndefined();
  });

  it("saves a typed fee as a number; a bad one sends nothing and says the range", () => {
    show();
    expect(btn("Save")!.disabled).toBe(true);
    type("abc");
    act(() => btn("Save")!.click());
    expect(h.save.mutate).not.toHaveBeenCalled();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("Enter a percentage from 0 to 10, with up to 2 decimals, or clear it.");
    type("2.9");
    act(() => btn("Save")!.click());
    expect(h.save.mutate).toHaveBeenCalledWith(2.9, expect.anything());
  });

  it("an emptied field is not a save of 0: Save says to enter a percentage or clear it", () => {
    show();
    type("");
    act(() => btn("Save")!.click());
    expect(h.save.mutate).not.toHaveBeenCalled();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("or clear it");
  });

  it("Clear sends null", () => {
    show();
    act(() => btn("Clear")!.click());
    expect(h.save.mutate).toHaveBeenCalledWith(null, expect.anything());
  });

  it("a failed save says the fee was not changed and offers Try again, which repeats the same save", () => {
    show();
    type("3");
    act(() => btn("Save")!.click());
    const opts = h.save.mutate.mock.calls[0]![1] as { onError: (e: unknown) => void };
    act(() => opts.onError({ status: 500, message: "boom" }));
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(FEE_SAVE_ERROR);
    act(() => btn("Try again")!.click());
    expect(h.save.mutate).toHaveBeenCalledTimes(2);
    expect(h.save.mutate.mock.calls[1]![0]).toBe(3);
  });

  it("a refused role says so in words (no Try again)", () => {
    show();
    type("3");
    act(() => btn("Save")!.click());
    const opts = h.save.mutate.mock.calls[0]![1] as { onError: (e: unknown) => void };
    act(() => opts.onError({ status: 403, message: "FORBIDDEN" }));
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(FEE_OWNER_ONLY);
    expect(btn("Try again")).toBeUndefined();
  });

  it("read only: the fee or Not set, no field, no Save", () => {
    h.access = { known: true, canDecide: false, canAct: true };
    show();
    expect(input()).toBeNull();
    expect(btn("Save")).toBeUndefined();
    expect(container.textContent).toContain("2.00 %");
    expect(container.textContent).toContain(FEE_OWNER_ONLY);
    h.q = { ...h.q, data: view({ paymentFeePct: null }) };
    show();
    expect(container.querySelector('[data-slot="payment-fee-readonly"]')?.textContent).toBe("Not set");
  });

  it("a failed read is an error with Try again, never Not set", () => {
    const refetch = vi.fn();
    h.q = { data: undefined, isPending: false, error: new Error("x"), refetch };
    show();
    expect(container.textContent).toContain(FEE_READ_ERROR);
    expect(container.textContent).not.toContain("Not set");
    expect(input()).toBeNull();
    act(() => btn("Try again")!.click());
    expect(refetch).toHaveBeenCalled();
  });

  it("loading has a status", () => {
    h.q = { data: undefined, isPending: true, error: null, refetch: vi.fn() };
    show();
    expect(container.querySelector('[role="status"]')?.getAttribute("aria-label")).toBe("Loading your payment fee…");
  });

  it("not your own storefront: says why, no field, no Save", () => {
    h.q = { ...h.q, data: view({ applies: false, reason: "A marketplace's fees come from its own rate card.", paymentFeePct: null }) };
    show();
    expect(container.textContent).toContain("A marketplace's fees come from its own rate card.");
    expect(input()).toBeNull();
    expect(btn("Save")).toBeUndefined();
  });

  it("a business with no store renders nothing", () => {
    h.noStore = true;
    h.q = { data: undefined, isPending: false, error: { status: 400, code: "NO_STORE_CONNECTED" }, refetch: vi.fn() };
    show();
    expect(container.textContent).toBe("");
  });

  it("a store switch drops a half-typed fee", () => {
    show();
    type("9");
    h.merchant = "m2";
    show();
    expect(input().value).toBe("2");
  });
});

describe("who set it, and when (OF-6)", () => {
  // 22 Dec 23:30 UTC is already 23 Dec in Kolkata. The tests pin the DAY in the business zone, never the locale's order of day and month.
  const AT = "2026-12-22T23:30:00.000Z";
  const fee = (over: Partial<PaymentFeeView>) => view({ setAt: AT, setBy: null, ...over });
  const inZone = (zone: string | null) => (iso: string, o: Intl.DateTimeFormatOptions) => (zone ? new Intl.DateTimeFormat("en-US", { ...o, timeZone: zone }).format(new Date(iso)) : null);
  const dayOf = (line: string | null) => /\b(\d{1,2})\b/.exec(line ?? "")?.[1];
  it("by the viewer: Set by you, with the day in the business zone", () => {
    const k = setLine(fee({ setBy: { you: true, name: null } }), inZone("Asia/Kolkata"));
    expect(k).toContain("Set by you · ");
    expect(dayOf(k)).toBe("23");
    expect(dayOf(setLine(fee({ setBy: { you: true, name: null } }), inZone("America/New_York")))).toBe("22");
  });
  it("by someone else: their name; unreadable name: a teammate", () => {
    expect(setLine(fee({ setBy: { you: false, name: "Asha Rao" } }), inZone("Asia/Kolkata"))).toMatch(/^Set by Asha Rao · /);
    expect(setLine(fee({ setBy: { you: false, name: null } }), inZone("Asia/Kolkata"))).toMatch(/^Set by a teammate · /);
  });
  it("nothing known about who: only the date", () => {
    const k = setLine(fee({ setBy: null }), inZone("Asia/Kolkata"));
    expect(k).not.toContain("Set by");
    expect(dayOf(k)).toBe("23");
  });
  it("a fee set before the api held the date, or not set at all: no line", () => {
    expect(setLine(view({ setAt: null, setBy: null }), inZone("Asia/Kolkata"))).toBeNull();
    expect(setLine(view({ paymentFeePct: null, setAt: AT, setBy: { you: true, name: null } }), inZone("Asia/Kolkata"))).toBeNull();
  });
  it("no business zone known: the date is left off, never the browser's", () => {
    expect(setLine(fee({ setBy: { you: true, name: null } }), inZone(null))).toBe("Set by you");
    expect(setLine(fee({ setBy: null }), inZone(null))).toBeNull();
  });
  it("the card never says Set by you for a teammate's fee", () => {
    h.q = { ...h.q, data: fee({ setBy: { you: false, name: "Asha Rao" } }) };
    show();
    expect(container.textContent).toContain("Set by Asha Rao");
    expect(container.textContent).not.toContain("Set by you");
  });
  it("an old fee draws no set line at all", () => {
    show();
    expect(container.querySelector('[data-slot="payment-fee-set-line"]')).toBeNull();
  });
  it("the example uses the store's currency symbol, and bare numbers when it is unknown", () => {
    expect(exampleLine("INR")).toContain("₹2 of every ₹100");
    expect(exampleLine("USD")).toContain("$2 of every $100");
    expect(exampleLine(null)).toContain("2 of every 100");
    expect(exampleLine(null)).not.toMatch(/[₹£$]/);
  });
});
