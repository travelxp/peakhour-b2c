// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import type { OwnOfferBudgetView } from "@/hooks/use-own-offer-budget";

const h = vi.hoisted(() => ({
  access: { known: true, canDecide: true, canAct: true },
  q: {} as Record<string, unknown>,
  save: {} as { mutate: ReturnType<typeof vi.fn>; reset: ReturnType<typeof vi.fn>; isPending: boolean; isError: boolean; error?: unknown },
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/hooks/use-can-decide-prices", () => ({ useCommerceAccess: () => h.access }));
vi.mock("@/hooks/use-own-offer-budget", () => ({ useOwnOfferBudget: () => h.q, useSetOwnOfferBudget: () => h.save }));

const { OwnOfferBudgetRow, parseBudgetInput, OWN_BUDGET_HELP, OWN_BUDGET_OWNER_ONLY, OWN_BUDGET_BAD_AMOUNT, OWN_BUDGET_IN_USE, OWN_BUDGET_NO_CURRENCY, OWN_BUDGET_NONE_SET } = await import("./own-offer-budget-row");

const base: OwnOfferBudgetView = { ownOfferBudget: null, storeCurrency: "GBP", storeDecimals: 2, inUse: true, helpLine: "x" };
let container: HTMLDivElement;
let root: Root;
const show = () => act(() => root.render(<OwnOfferBudgetRow />));
const input = () => container.querySelector("input") as HTMLInputElement;
const saveBtn = () => [...container.querySelectorAll("button")].find((b) => b.textContent === "Save") as HTMLButtonElement | undefined;
function type(v: string) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  act(() => { set.call(input(), v); input().dispatchEvent(new Event("input", { bubbles: true })); });
}

beforeEach(() => {
  h.access = { known: true, canDecide: true, canAct: true };
  h.q = { data: base };
  h.save = { mutate: vi.fn(), reset: vi.fn(), isPending: false, isError: false };
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });

describe("parseBudgetInput", () => {
  it("turns major units into whole minor units with the api's decimals and rejects the rest", () => {
    expect(parseBudgetInput("500", 2)).toBe(50000);
    expect(parseBudgetInput("1,250.50", 2)).toBe(125050);
    expect(parseBudgetInput("", 2)).toBeNull();
    expect(parseBudgetInput("0.5", 2)).toBe("bad");
    expect(parseBudgetInput("10.123", 2)).toBe("bad");
    expect(parseBudgetInput("abc", 2)).toBe("bad");
    expect(parseBudgetInput("100", 0)).toBe(100);
    expect(parseBudgetInput("99999999999", 2)).toBe("bad");
    // IDR: the api uses 0 decimals where Intl says 2
    expect(parseBudgetInput("50000", 0)).toBe(50000);
    expect(parseBudgetInput("50000.5", 0)).toBe("bad");
    // a three-decimal currency
    expect(parseBudgetInput("5.250", 3)).toBe(5250);
  });
  it("accepts a comma only as a thousands separator", () => {
    expect(parseBudgetInput("12,50", 2)).toBe("bad");
    expect(parseBudgetInput("1,25", 2)).toBe("bad");
    expect(parseBudgetInput("1,2345", 2)).toBe("bad");
    expect(parseBudgetInput(",500", 2)).toBe("bad");
    expect(parseBudgetInput("1,000", 2)).toBe(100000);
    expect(parseBudgetInput("12,345,678", 2)).toBe(1234567800);
  });
});

describe("Own offer budget row", () => {
  it("asks for nothing when the store has paid orders (the api's inUse is false), even with a saved budget", () => {
    h.q = { data: { ...base, inUse: false, ownOfferBudget: { amountMinor: 50000, currency: "GBP" } } };
    show();
    expect(container.querySelector("[data-slot=own-offer-budget]")).toBeNull();
    expect(container.textContent).not.toContain("kept for when orders stop");
  });

  it("says it could not check, and still offers the field, when the sales could not be read", () => {
    h.q = { data: { ...base, inUse: null } };
    show();
    expect(container.textContent).toContain("Couldn't check whether your store needs its own budget");
    expect(container.textContent).toContain("If your store has no paid orders in the last 30 days, Peakhour uses this");
    expect(container.textContent).not.toContain("Your store has no paid orders in the last 30 days, so");
    expect(container.querySelector("#own-offer-budget-input")).not.toBeNull();
  });

  it("renders the name, help line and the in-use line", () => {
    h.q = { data: { ...base, helpLine: OWN_BUDGET_HELP, ownOfferBudget: { amountMinor: 50000, currency: "GBP" } } };
    show();
    expect(container.textContent).toContain("Your own offer budget");
    expect(container.textContent).toContain(OWN_BUDGET_HELP);
    expect(container.textContent).toContain(OWN_BUDGET_IN_USE);
  });

  it("an owner saves the amount in minor units", () => {
    show();
    type("500");
    act(() => saveBtn()!.click());
    expect(h.save.mutate).toHaveBeenCalledWith(50000);
  });

  it("shows the saved amount and clearing sends null", () => {
    h.q = { data: { ...base, ownOfferBudget: { amountMinor: 50000, currency: "GBP" } } };
    show();
    expect(input().value).toBe("500.00");
    expect(container.textContent).toContain("GBP 500.00");
    type("");
    act(() => saveBtn()!.click());
    expect(h.save.mutate).toHaveBeenCalledWith(null);
  });

  it("staff read it: no field, no Save, an owner-only line", () => {
    h.access = { known: true, canDecide: false, canAct: true };
    h.q = { data: { ...base, ownOfferBudget: { amountMinor: 50000, currency: "GBP" } } };
    show();
    expect(input()).toBeNull();
    expect(saveBtn()).toBeUndefined();
    expect(container.textContent).toContain(OWN_BUDGET_OWNER_ONLY);
    expect(container.textContent).toContain("GBP 500.00");
  });

  it("refuses a bad amount before calling the api", () => {
    show();
    type("0.5");
    act(() => saveBtn()!.click());
    expect(h.save.mutate).not.toHaveBeenCalled();
    expect(container.textContent).toContain(OWN_BUDGET_BAD_AMOUNT);
  });

  it("shows the api's 400 BAD_AMOUNT as the amount message", () => {
    h.save = { mutate: vi.fn(), reset: vi.fn(), isPending: false, isError: true, error: { status: 400, code: "BAD_AMOUNT" } };
    show();
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(OWN_BUDGET_BAD_AMOUNT);
  });

  it("says when the saved budget is in another currency", () => {
    h.q = { data: { ...base, ownOfferBudget: { amountMinor: 50000, currency: "EUR" } } };
    show();
    expect(container.textContent).toContain("is in EUR, but your store sells in GBP. Set it again in GBP.");
  });

  it("renders nothing until the api answers", () => {
    h.q = { data: undefined };
    show();
    expect(container.innerHTML).toBe("");
  });

  it("uses the api's decimals (IDR: 0), not Intl's", () => {
    h.q = { data: { ...base, storeCurrency: "IDR", storeDecimals: 0, ownOfferBudget: { amountMinor: 500000, currency: "IDR" } } };
    show();
    expect(input().value).toBe("500000");
    expect(container.textContent).toContain("IDR 500,000.");
    type("750000");
    act(() => saveBtn()!.click());
    expect(h.save.mutate).toHaveBeenCalledWith(750000);
  });

  it("starts the field empty when the saved budget is in another currency", () => {
    h.q = { data: { ...base, ownOfferBudget: { amountMinor: 50000, currency: "EUR" } } };
    show();
    expect(input().value).toBe("");
  });

  it("hides the field and says so when the store currency is unknown", () => {
    h.q = { data: { ...base, storeCurrency: null, storeDecimals: null } };
    show();
    expect(input()).toBeNull();
    expect(container.textContent).toContain(OWN_BUDGET_NO_CURRENCY);
  });

  it("maps an api 400 BAD_REQUEST to the unknown-currency line", () => {
    h.save = { mutate: vi.fn(), reset: vi.fn(), isPending: false, isError: true, error: { status: 400, code: "BAD_REQUEST" } };
    show();
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(OWN_BUDGET_NO_CURRENCY);
  });

  it("clears a stale save error when typing", () => {
    h.save = { mutate: vi.fn(), reset: vi.fn(), isPending: false, isError: true, error: { status: 500 } };
    show();
    type("5");
    expect(h.save.reset).toHaveBeenCalled();
  });

  it("keeps what is being typed when the same answer is refetched", () => {
    show();
    type("42");
    h.q = { data: { ...base } };
    show();
    expect(input().value).toBe("42");
  });

  it("says no budget is set (not 'this is your budget') when inUse and nothing usable is saved", () => {
    show();
    expect(container.textContent).toContain(OWN_BUDGET_NONE_SET);
    expect(container.textContent).not.toContain(OWN_BUDGET_IN_USE);
    h.q = { data: { ...base, ownOfferBudget: { amountMinor: 50000, currency: "EUR" } } };
    show();
    expect(container.textContent).toContain(OWN_BUDGET_NONE_SET);
    expect(container.textContent).not.toContain(OWN_BUDGET_IN_USE);
  });

  it("renders the api's help line, falling back to the built-in one", () => {
    h.q = { data: { ...base, helpLine: "From the api." } };
    show();
    expect(container.textContent).toContain("From the api.");
    h.q = { data: { ...base, helpLine: "" } };
    show();
    expect(container.textContent).toContain(OWN_BUDGET_HELP);
  });
});
