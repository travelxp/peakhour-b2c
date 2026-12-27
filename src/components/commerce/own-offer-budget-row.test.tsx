// @vitest-environment jsdom
// The offer budget card (approved `offer-budget`, owner 2026-12-24). Shapes are the api's `OwnOfferBudgetView` with its `budget` card (offer-budget-card.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import type { OfferBudgetCardData, OwnOfferBudgetView } from "@/hooks/use-own-offer-budget";
import { ApiError } from "@/lib/api";

const h = vi.hoisted(() => ({
  access: { known: true, canDecide: true, canAct: true },
  noZone: false,
  q: {} as Record<string, unknown>,
  save: {} as { mutate: ReturnType<typeof vi.fn>; reset: ReturnType<typeof vi.fn>; isPending: boolean; isError: boolean; error?: unknown },
  limit: {} as { mutate: ReturnType<typeof vi.fn>; reset: ReturnType<typeof vi.fn>; isPending: boolean; isError: boolean; error?: unknown },
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/hooks/use-can-decide-prices", () => ({ useCommerceAccess: () => h.access }));
vi.mock("@/hooks/use-own-offer-budget", () => ({ useOwnOfferBudget: () => h.q, useSetOwnOfferBudget: () => h.save }));
vi.mock("@/hooks/use-commerce-offers", () => ({ useOffers: () => ({ data: { timezone: "Asia/Kolkata", offers: [] } }), useChangeOfferLimit: () => h.limit }));
vi.mock("@/hooks/use-commerce-money", () => ({ useCommerceMoney: () => (m: number, c: string) => `${c} ${(m / 100).toFixed(2)}` }));
vi.mock("@/components/commerce/offers-running", () => ({ useOfferDate: () => (iso: string | null) => (iso && !h.noZone ? `d:${iso.slice(0, 10)}` : null) }));

const { OfferBudgetCard, parseBudgetInput, BUDGET_FOOT, BUDGET_UNREADABLE, OWN_BUDGET_OWNER_ONLY, OWN_BUDGET_BAD_AMOUNT, OWN_BUDGET_NO_CURRENCY } = await import("./own-offer-budget-row");

const card: OfferBudgetCardData = {
  totalMinor: 1000000, givenMinor: 66900, keptMinor: 633100, freeMinor: 300000, source: "suggested", suggestedMinor: 1000000, marginMinor: 10000000, pct: 10, unreadable: null,
  offers: [{ campaignId: "c1", recommendationId: "r1", title: "12% off Garam masala", givenMinor: 40800, keptMinor: 259200, limitMinor: 300000, endsAt: "2026-12-30T10:00:00Z", holds: "running", heldUntil: "2026-12-30T10:00:00Z", why: "Kept for this offer until it ends or you stop it." }],
};
const base: OwnOfferBudgetView = { ownOfferBudget: null, storeCurrency: "INR", storeDecimals: 2, inUse: false, helpLine: "x", canEdit: true, budget: card };
let container: HTMLDivElement;
let root: Root;
const show = () => act(() => root.render(<OfferBudgetCard />));
const text = () => container.textContent ?? "";
const btn = (label: string) => [...container.querySelectorAll("button")].find((b) => b.textContent === label) as HTMLButtonElement | undefined;
const radios = () => [...container.querySelectorAll('input[type="radio"]')] as HTMLInputElement[];
function type(el: HTMLInputElement, v: string) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  act(() => { set.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); });
}
const own = () => container.querySelector("#own-offer-budget-input") as HTMLInputElement;

beforeEach(() => {
  h.noZone = false;
  window.history.replaceState(null, "", "/");
  h.access = { known: true, canDecide: true, canAct: true };
  h.q = { data: base, isError: false, isFetching: false, refetch: vi.fn() };
  h.save = { mutate: vi.fn(), reset: vi.fn(), isPending: false, isError: false };
  h.limit = { mutate: vi.fn(), reset: vi.fn(), isPending: false, isError: false };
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

describe("Offer budget card", () => {
  it("shows total, given, kept, free and each offer holding money, shown whatever the sales", () => {
    show();
    const t = text();
    expect(t).toContain("Total INR 10000.00");
    expect(t).toContain("Given so far INR 669.00");
    expect(t).toContain("Kept for running offers INR 6331.00");
    expect(t).toContain("Free for new offers INR 3000.00");
    expect(t).toContain("INR 408.00 given · INR 2592.00 kept until it ends on d:2026-12-30");
    expect(t).toContain(BUDGET_FOOT);
    expect(t).toContain("10% of the INR 100000.00 margin you made in the last 30 days.");
    expect(container.querySelector('[role="img"]')!.getAttribute("aria-label")).toBe("Of INR 10000.00: INR 669.00 given, INR 6331.00 kept for running offers, INR 3000.00 free");
  });

  it("an unreadable card is said with a retry, never zeros", () => {
    h.q = { ...h.q, data: { ...base, budget: { ...card, totalMinor: null, givenMinor: null, keptMinor: null, freeMinor: null, offers: [], unreadable: "read_failed" } } };
    show();
    expect(text()).toContain(BUDGET_UNREADABLE);
    expect(text()).not.toContain("0.00");
    act(() => btn("Try again")!.click());
    expect(h.q.refetch).toHaveBeenCalled();
  });

  it("a given figure that could not be read is not 0, on the total and on its offer", () => {
    h.q = { ...h.q, data: { ...base, budget: { ...card, givenMinor: null, offers: [{ ...card.offers[0]!, givenMinor: null }] } } };
    show();
    expect(text()).toContain("Given so far couldn't be read");
    expect(text()).toContain("What it has given couldn't be read");
    expect(container.querySelector('[role="img"]')).toBeNull();
    expect(btn("Try again")).toBeDefined();
  });

  it("a total that is not known says so", () => {
    h.q = { ...h.q, data: { ...base, budget: { ...card, totalMinor: null, freeMinor: null, source: null, suggestedMinor: null, marginMinor: null } } };
    show();
    expect(text()).toContain("Total Not known");
    expect(text()).toContain("Peakhour's suggestion: Not known");
  });

  it("a failed read of the card offers a retry; no store shows nothing", () => {
    h.q = { data: undefined, isError: true, isFetching: false, refetch: vi.fn(), error: new ApiError("INTERNAL", "x", 500) };
    show();
    expect(text()).toContain(BUDGET_UNREADABLE);
    h.q = { ...h.q, error: new ApiError("NO_STORE", "x", 404) };
    show();
    expect(text()).toBe("");
  });

  it("says so when the currency is not known", () => {
    h.q = { ...h.q, data: { ...base, storeCurrency: null, storeDecimals: null } };
    show();
    expect(text()).toContain(OWN_BUDGET_NO_CURRENCY);
  });

  it("saves my own amount in minor units, and the suggestion as null", () => {
    show();
    act(() => btn("Save budget")!.click());
    expect(h.save.mutate).toHaveBeenLastCalledWith(null);
    act(() => radios()[1]!.click());
    type(own(), "12,500");
    act(() => btn("Save budget")!.click());
    expect(h.save.mutate).toHaveBeenLastCalledWith(1250000);
    type(own(), "0");
    h.save.mutate.mockClear();
    act(() => btn("Save budget")!.click());
    expect(h.save.mutate).not.toHaveBeenCalled();
    expect(text()).toContain(OWN_BUDGET_BAD_AMOUNT);
  });

  it("my own amount states the least it can be when the api gives it, and only then", () => {
    h.q = { ...h.q, data: { ...base, budget: { ...card, minimumOwnMinor: 700000 } } };
    show();
    expect(text()).toContain("It can't be less than the INR 7000.00 already given or kept.");
    h.q = { ...h.q, data: { ...base, budget: { ...card, minimumOwnMinor: null } } };
    show();
    expect(text()).toContain("It can't be less than what is already given or kept.");
  });

  it("with no source from the api the suggestion is not preselected: the own amount is, or nothing and Save is off", () => {
    h.q = { ...h.q, data: { ...base, budget: { ...card, totalMinor: null, source: null, suggestedMinor: null } } };
    show();
    expect(radios().some((r) => r.checked)).toBe(false);
    expect(btn("Save budget")!.disabled).toBe(true);
    h.q = { ...h.q, data: { ...base, ownOfferBudget: { amountMinor: 800000, currency: "INR" }, budget: { ...card, totalMinor: null, source: null, suggestedMinor: null } } };
    show();
    expect(radios()[1]!.checked).toBe(true);
    act(() => btn("Save budget")!.click());
    expect(h.save.mutate).toHaveBeenCalledWith(800000);
  });

  it("an amount in another currency is said outside the folded part and never saved in the new one", () => {
    h.q = { ...h.q, data: { ...base, storeCurrency: "USD", ownOfferBudget: { amountMinor: 800000, currency: "INR", always: true } } };
    show();
    const warning = [...container.querySelectorAll('[role="status"]')].find((p) => p.textContent!.includes("is in INR"))!;
    expect(warning.closest("details")).toBeNull();
    act(() => radios()[1]!.click());
    act(() => btn("Save budget")!.click());
    expect(h.save.mutate).not.toHaveBeenCalled();
    expect(text()).toContain(OWN_BUDGET_BAD_AMOUNT);
  });

  it("a card that could not be read again says its figures may be old", () => {
    h.q = { ...h.q, isError: true };
    show();
    expect(container.querySelector("[data-slot=offer-budget-stale]")!.textContent).toContain("couldn't be refreshed");
  });

  it("starts on the merchant's own amount when it is the one in use", () => {
    h.q = { ...h.q, data: { ...base, ownOfferBudget: { amountMinor: 1200000, currency: "INR", always: true }, budget: { ...card, source: "own" } } };
    show();
    expect(radios()[1]!.checked).toBe(true);
    expect(own().value).toBe("12000.00");
  });

  it.each([
    ["BELOW_COMMITTED", 400, "Your offers have already given or kept INR 7,000.00, so the budget can't be less than that."],
    ["BUSY", 409, "Another offer is being decided for this store."],
    ["UNREADABLE", 503, "What your offers have given and kept couldn't be read. Try again in a moment."],
  ])("says the api's sentence for %s", (code, status, message) => {
    h.save = { ...h.save, isError: true, error: new ApiError(code, message, status) };
    show();
    expect(text()).toContain(message);
  });

  it("changes a running offer's limit through its own control", () => {
    show();
    act(() => btn("Change limit")!.click());
    type(container.querySelector("#offer-limit-c1") as HTMLInputElement, "4,000");
    act(() => btn("Save")!.click());
    expect(h.limit.mutate).toHaveBeenCalledWith({ campaignId: "c1", spendLimitMinor: 400000 }, expect.anything());
  });

  it("an offer that is not running has no limit control", () => {
    h.q = { ...h.q, data: { ...base, budget: { ...card, offers: [{ ...card.offers[0]!, holds: "waiting_to_start" }] } } };
    show();
    expect(btn("Change limit")).toBeUndefined();
  });

  it.each([[false, true], [true, false]])("is read only for a role or an api that says no (canDecide %s, canEdit %s)", (canDecide, canEdit) => {
    h.access = { known: true, canDecide, canAct: true };
    h.q = { ...h.q, data: { ...base, canEdit } };
    show();
    expect(btn("Save budget")).toBeUndefined();
    expect(btn("Change limit")).toBeUndefined();
    expect(text()).toContain(OWN_BUDGET_OWNER_ONLY);
  });
});

describe("browser check", () => {
  it("4: an end date that cannot be shown is worded, never a claim it has none", async () => {
    h.noZone = true;
    await show();
    expect(text()).toContain("kept until it ends");
    expect(text()).not.toContain("until you stop it ");
    expect(text()).not.toContain("kept until you stop it");
  });

  it("7: a saved budget and a changed limit are announced", async () => {
    h.save = { ...h.save, isSuccess: true } as typeof h.save;
    h.limit = { ...h.limit, isSuccess: true } as typeof h.limit;
    await show();
    const said = [...container.querySelectorAll("[aria-live=polite]")].map((e) => e.textContent);
    expect(said).toContain("Budget saved.");
    expect(said).toContain("Limit changed.");
  });

  it("'Set my own amount' lands with the editor open; a plain visit does not", async () => {
    await show();
    expect(container.querySelector("details")!.open).toBe(false);
    act(() => root.unmount());
    root = createRoot(container);
    window.history.replaceState(null, "", "/?budget=edit");
    await show();
    expect(container.querySelector("details")!.open).toBe(true);
  });
});
