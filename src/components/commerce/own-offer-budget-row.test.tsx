// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import type { OwnOfferBudgetView } from "@/hooks/use-own-offer-budget";

const h = vi.hoisted(() => ({
  access: { known: true, canDecide: true, canAct: true },
  q: {} as Record<string, unknown>,
  save: {} as { mutate: ReturnType<typeof vi.fn>; isPending: boolean; isError: boolean; error?: unknown },
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/hooks/use-can-decide-prices", () => ({ useCommerceAccess: () => h.access }));
vi.mock("@/hooks/use-own-offer-budget", () => ({ useOwnOfferBudget: () => h.q, useSetOwnOfferBudget: () => h.save }));

const { OwnOfferBudgetRow, parseBudgetInput, OWN_BUDGET_HELP, OWN_BUDGET_OWNER_ONLY, OWN_BUDGET_BAD_AMOUNT, OWN_BUDGET_IN_USE } = await import("./own-offer-budget-row");

const base: OwnOfferBudgetView = { ownOfferBudget: null, storeCurrency: "GBP", inUse: true, helpLine: "x" };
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
  h.save = { mutate: vi.fn(), isPending: false, isError: false };
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });

describe("parseBudgetInput", () => {
  it("turns major units into whole minor units and rejects the rest", () => {
    expect(parseBudgetInput("500", "GBP")).toBe(50000);
    expect(parseBudgetInput("1,250.50", "GBP")).toBe(125050);
    expect(parseBudgetInput("", "GBP")).toBeNull();
    expect(parseBudgetInput("0.5", "GBP")).toBe("bad");
    expect(parseBudgetInput("10.123", "GBP")).toBe("bad");
    expect(parseBudgetInput("abc", "GBP")).toBe("bad");
    expect(parseBudgetInput("100", "JPY")).toBe(100);
    expect(parseBudgetInput("99999999999", "GBP")).toBe("bad");
  });
});

describe("Own offer budget row", () => {
  it("renders the name, help line and the in-use line", () => {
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
    h.save = { mutate: vi.fn(), isPending: false, isError: true, error: { status: 400, code: "BAD_AMOUNT" } };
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
});
