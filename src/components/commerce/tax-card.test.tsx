// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import type { TaxRateView } from "@/hooks/use-tax-rate";

const h = vi.hoisted(() => ({
  access: { known: true, canDecide: true, canAct: true },
  q: {} as Record<string, unknown>,
  save: {} as { mutate: ReturnType<typeof vi.fn>; isPending: boolean },
  business: { _id: "b1" } as { _id: string } | null,
  noStore: false,
  merchant: "m1" as string | undefined,
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/hooks/use-can-decide-prices", () => ({ useCommerceAccess: () => h.access }));
vi.mock("@/hooks/use-tax-rate", () => ({ useTaxRate: () => h.q, useSetTaxRate: () => h.save }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatNumber: (n: number) => String(n) }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ merchantId: h.merchant }) }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: h.business }) }));
vi.mock("@/components/commerce/commerce-states", () => ({ isNoStore: () => h.noStore }));

const { TaxCard, TAX_OWNER_ONLY, TAX_SAVE_ERROR } = await import("./tax-card");

const view = (over: Partial<TaxRateView> = {}): TaxRateView => ({ taxInclusive: true, taxRatePct: 5, source: "orders", setPct: null, learnedPct: 5, ...over });

let container: HTMLDivElement;
let root: Root;
const show = () => act(() => root.render(<TaxCard />));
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
  h.q = { data: view(), isPending: false, error: null, refetch: vi.fn() };
  h.save = { mutate: vi.fn(), isPending: false };
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });

describe("Tax in your prices card", () => {
  it("says the prices include tax and that the rate was learned from orders", () => {
    show();
    expect(container.textContent).toContain("Your shop prices include tax");
    expect(container.textContent).toContain("Learned from your orders");
    expect(container.textContent).not.toMatch(/₹|£|\$/);
  });

  it("says 'not known yet' for an unknown inclusive flag, and 'no rate yet' with no rate, never 0", () => {
    h.q = { ...h.q, data: view({ taxInclusive: null, taxRatePct: null, source: null, learnedPct: null }) };
    show();
    expect(container.textContent).toContain("Not known yet whether prices include tax");
    expect(container.textContent).toContain("No rate yet");
    expect(container.textContent).not.toContain("0% in use");
  });

  it("saves a typed rate as a number, and nothing is sent for a bad one", () => {
    show();
    expect(btn("Save")!.disabled).toBe(true);
    type("abc");
    act(() => btn("Save")!.click());
    expect(h.save.mutate).not.toHaveBeenCalled();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("Enter a percentage from 0 to 100, or clear it.");
    type("12.5");
    act(() => btn("Save")!.click());
    expect(h.save.mutate).toHaveBeenCalledWith(12.5, expect.anything());
  });

  it("clears the merchant's own rate with null, and only offers Clear when one is set", () => {
    show();
    expect(btn("Clear my rate")).toBeUndefined();
    h.q = { ...h.q, data: view({ setPct: 18, taxRatePct: 18, source: "merchant" }) };
    show();
    expect(container.textContent).toContain("Set by you");
    act(() => btn("Clear my rate")!.click());
    expect(h.save.mutate).toHaveBeenCalledWith(null, expect.anything());
  });

  it("shows the api's refusal in words, never the raw error", () => {
    show();
    type("7");
    act(() => btn("Save")!.click());
    const opts = h.save.mutate.mock.calls[0]![1] as { onError: (e: unknown) => void };
    act(() => opts.onError({ status: 403, message: "FORBIDDEN" }));
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(TAX_OWNER_ONLY);
    act(() => opts.onError({ status: 500, message: "boom" }));
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(TAX_SAVE_ERROR);
  });

  it("is read only for a non-owner: the rate and its source, no field, no Save", () => {
    h.access = { known: true, canDecide: false, canAct: true };
    show();
    expect(input()).toBeNull();
    expect(btn("Save")).toBeUndefined();
    expect(container.textContent).toContain(TAX_OWNER_ONLY);
    expect(container.textContent).toContain("5%");
  });

  it("a failed read is an error with Try again, never a blank rate", () => {
    const refetch = vi.fn();
    h.q = { data: undefined, isPending: false, error: new Error("x"), refetch };
    show();
    expect(container.textContent).toMatch(/load the tax rate/i);
    act(() => btn("Try again")!.click());
    expect(refetch).toHaveBeenCalled();
    expect(input()).toBeNull();
  });

  it("a business with no store renders nothing, never Couldn't load", () => {
    h.noStore = true;
    h.q = { data: undefined, isPending: false, error: { status: 400, code: "NO_STORE_CONNECTED" }, refetch: vi.fn() };
    show();
    expect(container.textContent).toBe("");
  });

  it("loads with a status, and a business switch drops a half-typed rate", () => {
    h.q = { data: undefined, isPending: true, error: null, refetch: vi.fn() };
    show();
    expect(container.querySelector('[role="status"]')).not.toBeNull();
    h.q = { data: view(), isPending: false, error: null, refetch: vi.fn() };
    show();
    type("9");
    expect(input().value).toBe("9");
    h.business = { _id: "b2" };
    show();
    expect(input().value).toBe("");
  });

  it("tax-inclusive with no rate says price tests and offers wait, and never says the tax is taken out", () => {
    h.q = { ...h.q, data: view({ taxInclusive: true, taxRatePct: null, source: null, learnedPct: null }) };
    show();
    expect(container.textContent).toContain("price tests and offers wait until there is one");
    expect(container.textContent).not.toContain("takes the tax out");
  });

  it("an unknown inclusive flag says it is read from the store and margins assume no tax", () => {
    h.q = { ...h.q, data: view({ taxInclusive: null, taxRatePct: null, source: null, learnedPct: null }) };
    show();
    expect(container.textContent).toContain("Peakhour reads this from your store. Until then, margins are worked out as if tax is not included.");
  });

  it("tax not included takes nothing out", () => {
    h.q = { ...h.q, data: view({ taxInclusive: false }) };
    show();
    expect(container.textContent).toContain("Nothing is taken out");
  });

  it("after Clear the message follows the returned view: no orders rate means no rate, never 'orders again'", () => {
    h.q = { ...h.q, data: view({ setPct: 18, taxRatePct: 18, source: "merchant", learnedPct: null }) };
    show();
    expect(container.textContent).not.toContain("from your orders again");
    act(() => btn("Clear my rate")!.click());
    const o = h.save.mutate.mock.calls[0]![1] as { onSuccess: (v: TaxRateView) => void };
    act(() => o.onSuccess(view({ taxInclusive: true, taxRatePct: null, source: null, setPct: null, learnedPct: null })));
    const msg = container.querySelector('[role="status"]')?.textContent ?? "";
    expect(msg).toContain("no rate now");
    expect(msg).not.toContain("orders");
    act(() => o.onSuccess(view({ taxRatePct: 5, setPct: null, learnedPct: 5 })));
    expect(container.querySelector('[role="status"]')?.textContent).toContain("rate from your orders (5%) again");
  });

  it("a store switch inside one business drops a half-typed rate", () => {
    show();
    type("9");
    h.merchant = "m2";
    show();
    expect(input().value).toBe("");
  });
});
