// @vitest-environment jsdom
// "Create an offer" (approved page `commerce-offer-new`, owner 2026-12-24): each drawn state, and the rules that keep it honest.
// Shapes are the api's (compose-service.ts `OfferPreviewCard`, `MarginWarning`, `ownBudgetOffer`); paths are the mounted routes.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { ApiError } from "@/lib/api";

const h = vi.hoisted(() => ({
  access: { known: true, canDecide: true, canAct: true },
  turn: { mutateAsync: vi.fn(), isPending: false },
  refine: { mutate: vi.fn(), isPending: false },
  approve: { mutate: vi.fn(), isPending: false },
  abandon: { mutate: vi.fn() },
  requote: { mutate: vi.fn(), isPending: false },
  budget: { data: undefined as unknown, isError: false, isFetching: false, refetch: vi.fn() },
  curBiz: () => "b1",
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/hooks/use-can-decide-prices", () => ({ useCommerceAccess: () => h.access }));
vi.mock("@/hooks/use-commerce-money", () => ({ useCommerceMoney: () => (m: number, c: string) => `${c} ${(m / 100).toFixed(2)}` }));
vi.mock("@/hooks/use-commerce-offers", () => ({ useComposeBlockers: () => ({ data: { canDescribe: true, blockers: [] }, isPending: false }), useComposeTurn: () => h.turn, useComposeRefine: () => h.refine, useComposeApprove: () => h.approve, useComposeAbandon: () => h.abandon, useComposeRequote: () => h.requote, useOffers: () => ({ data: { timezone: "Asia/Kolkata", offers: [] } }), useCurrentBusinessId: () => h.curBiz, useOffersWhileSettingUp: () => ({ data: undefined, refetch: undefined, dataUpdatedAt: 0 }), useDismissOfferIdea: () => ({ mutate: vi.fn(), isPending: false }), useChangeOfferLimit: () => ({ mutate: vi.fn(), reset: vi.fn(), isPending: false, isError: false }) }));
vi.mock("@/hooks/use-own-offer-budget", () => ({ useOwnOfferBudget: () => h.budget, useSetOwnOfferBudget: () => ({ mutate: vi.fn(), reset: vi.fn(), isPending: false, isError: false }) }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatDate: (iso: string) => `d:${iso.slice(0, 10)}`, formatNumber: (n: number) => String(n) }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ path: (p: string) => p, merchantId: "m1" }) }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" } }) }));
vi.mock("next/link", () => ({ default: (p: { href: string; children: unknown; className?: string }) => <a href={p.href} className={p.className}>{p.children as never}</a> }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), warning: vi.fn() } }));

const { OfferComposer } = await import("./offers-composer");

const spend = { limitMinor: 250000, limitSource: "default", minMinor: 30000, maxMinor: 300000, fullDiscountPerOrderMinor: 30000, saverRange: { fromMinor: 12000, toMinor: 30000 }, expectedOrders: 10, basis: "products", expectedGiveAwayMinor: 200000, ordersCovered: 12, freeMinor: 300000, budgetTotalMinor: 1000000, sentence: "You usually sell about 10 in 5 days, going by these products' last 30 days." };
const product = (id: string, title: string, margin: number | null) => ({ id, title, priceMinor: 120000, currency: "INR", marginAfterPct: margin, perUnitGivenAwayMinor: 12000, finalPriceMinor: 108000 });
const preview = (over: Record<string, unknown> = {}) => ({
  type: "offer_preview", sessionId: "s1", title: "10% off Gift hampers for 5 days", subtitle: "", depthPercent: 10, offerKind: "percent_off",
  window: { startsAt: null, endsAt: null, durationHours: 120, read: null },
  products: [product("p1", "Small spice hamper", 44), product("p2", "Grand spice hamper", 37)],
  dropped: [{ id: "p9", title: "Tea lovers' hamper", detail: "Out of stock." }],
  terms: { currency: "INR", capMinor: null }, capSource: "none",
  spend,
  price: { peaks: 25, free: false, token: "tok", expiresAt: Date.now() + 600_000 },
  shopifyConflicts: { state: "checked", items: [], ids: [] },
  ...over,
});
const refine = { depth: { current: 10, cap: 90, options: [5, 10, 20] }, window: { options: [] }, products: [{ id: "p1", title: "Small spice hamper", included: true }], editsLeft: 10 };
const warn = (products: unknown[]) => ({ floorPct: 35, products });
const low = { productId: "p2", title: "Grand spice hamper", marginPct: 29, priceMinor: 300000, offerPriceMinor: 240000, keepMinor: 70000, detail: "x" };
const loss = { productId: "p1", title: "Small spice hamper", marginPct: -13, priceMinor: 300000, offerPriceMinor: 150000, keepMinor: -20000, detail: "x" };
const noCost = { productId: "p3", title: "Gift wrap", marginPct: null, detail: "x" };
const partial = { productId: "p2", title: "Grand spice hamper", marginPct: 20, costMissing: true, keepMinor: 1000, offerPriceMinor: 100000, detail: "x" };
const answer = (p = preview()) => ({ kind: "preview", sessionId: "s1", preview: p, refine });

let container: HTMLDivElement;
let root: Root;
const text = () => container.textContent ?? "";
const btn = (label: string) => [...document.querySelectorAll("button")].filter((b) => b.textContent?.includes(label)).pop() as HTMLButtonElement | undefined;
const tick = () => container.querySelector('input[type="checkbox"]') as HTMLInputElement | null;
const approveBtn = () => btn("Approve and start")!;
const click = (el: HTMLElement) => act(() => el.click());
const setValue = (el: HTMLInputElement | HTMLTextAreaElement, v: string) => {
  const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")!.set!;
  return act(() => { set.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); });
};
/** Type a sentence and press Show me the offer; the api answers `a`. */
async function open(a: unknown) {
  h.turn.mutateAsync = vi.fn(async () => a);
  await act(() => root.render(<OfferComposer />));
  await setValue(container.querySelector("textarea")!, "10% off hampers for 5 days");
  await click(btn("Show me the offer")!);
}
const confirmApprove = async () => {
  await click(approveBtn());
  await click(btn("Approve and start")!);
};
/** The next refine is answered with `a`. */
const refineAnswers = (a: unknown) => { h.refine.mutate = vi.fn((_i: unknown, o: { onSuccess: (x: unknown) => void }) => o.onSuccess(a)); };
const approveFails = (e: unknown) => { h.approve.mutate = vi.fn((_i: unknown, o: { onError: (x: unknown) => void }) => o.onError(e)); };
const approveAnswers = (r: unknown) => { h.approve.mutate = vi.fn((_i: unknown, o: { onSuccess: (x: unknown) => void }) => o.onSuccess(r)); };

beforeEach(() => {
  h.access = { known: true, canDecide: true, canAct: true };
  h.turn = { mutateAsync: vi.fn(), isPending: false };
  h.refine = { mutate: vi.fn(), isPending: false };
  h.approve = { mutate: vi.fn(), isPending: false };
  h.abandon = { mutate: vi.fn() };
  h.requote = { mutate: vi.fn(), isPending: false };
  h.budget = { data: { storeCurrency: "INR", storeDecimals: 2 }, isError: false, isFetching: false, refetch: vi.fn() };
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); document.body.innerHTML = ""; });

describe("the drawn states", () => {
  it("start: the box, the one button, and no choices before there is an offer", async () => {
    await act(() => root.render(<OfferComposer />));
    expect(text()).toContain("Describe it");
    expect(text()).toContain("Buy one get one, bundles and spend-over offers: describe them above.");
    expect(btn("Show me the offer")).toBeDefined();
    expect(container.querySelector("[data-slot=composer-picks]")).toBeNull();
  });

  it("which products: the api's question with each choice and its line", async () => {
    await open({ kind: "choose", sessionId: "s1", message: "Which hampers do you mean?", choose: [{ id: "type:Gift hampers", label: "Gift hampers", detail: "Product type · 4 products" }] });
    expect(container.querySelector("h2")!.textContent).toBe("Which hampers do you mean?");
    expect(btn("Gift hampers")!.textContent).toContain("Product type · 4 products");
  });

  it("ready to approve: the figures are the api's, with the limit, the cap row and No clash", async () => {
    await open(answer());
    const t = text();
    expect(t).toContain("preview · nothing is live");
    expect(t).toContain("INR 120.00 to INR 300.00");
    expect(t).toContain("after about 12 orders");
    expect(t).toContain("or in 5 days · gives away up to about INR 2500.00");
    expect(t).toContain("INR 2500.00, from the INR 3000.00 free in your budget. You usually sell about 10 in 5 days");
    expect(t).toContain("No limit. Everyone gets the full 10%.");
    expect(t).toContain("No clash");
    expect(t).toContain("1 product left out");
    expect(tick()).toBeNull();
    expect(approveBtn().disabled).toBe(false);
    expect(approveBtn().textContent).toContain("25 Peaks");
    expect(t).toContain("It goes live in your store. You can stop it any time.");
    expect(t).not.toContain("AI credits");
  });

  it("low margin: warned, and Approve waits for the tick", async () => {
    await open(answer(preview({ marginWarning: warn([low]) })));
    expect(text()).toContain("This leaves less than your usual 35% margin on 1 of 2 products.");
    expect(text()).toContain("Grand spice hamper is at 29%: you keep INR 700.00 on each.");
    expect(container.querySelector("[role=alert]")).not.toBeNull();
    expect(tick()!.closest("label")!.textContent).toContain("Run it at this margin");
    expect(approveBtn().disabled).toBe(true);
    expect(text()).toContain("Tick the box above to go on.");
    await click(tick()!);
    expect(approveBtn().disabled).toBe(false);
  });

  it("below cost: the loss in the api's figures", async () => {
    await open(answer(preview({ marginWarning: warn([loss]) })));
    expect(text()).toContain("You would lose money on 1 of 2 products.");
    expect(text()).toContain("it sells for INR 1500.00 and each one loses INR 200.00.");
    expect(tick()!.closest("label")!.textContent).toContain("Sell below cost anyway");
  });

  it("cost missing: names a product the table has not, and a null margin is never 0%", async () => {
    await open(answer(preview({ products: [product("p1", "Small spice hamper", null), product("p2", "Grand spice hamper", 37)], marginWarning: warn([noCost]) })));
    expect(text()).toContain("Profit isn't known for Gift wrap.");
    expect(tick()!.closest("label")!.textContent).toContain("Include it without knowing the profit");
    const row = [...container.querySelectorAll("tbody tr")].find((r) => r.textContent!.includes("Small spice hamper"))!;
    expect(row.textContent).toContain("Not known");
    expect(row.textContent).not.toContain("0%");
  });

  it("a line with a figure and a missing cost shows both", async () => {
    await open(answer(preview({ products: [product("p1", "Small spice hamper", 44), product("p2", "Grand spice hamper", null)], marginWarning: warn([partial]) })));
    const row = [...container.querySelectorAll("tbody tr")].find((r) => r.textContent!.includes("Grand spice hamper"))!;
    expect(row.textContent).toContain("20%");
    expect(row.textContent).toContain("a cost is missing");
  });

  it("one tick covers every kind shown, in its words", async () => {
    await open(answer(preview({ marginWarning: warn([loss, low, noCost]) })));
    expect(container.querySelectorAll('input[type="checkbox"]')).toHaveLength(1);
    expect(tick()!.closest("label")!.textContent).toContain("Go ahead: sell below cost, run below my usual margin and include products without knowing the profit");
  });

  it("seen by an editor: no tick, no limit buttons, no approval, and who to ask", async () => {
    h.access = { known: true, canDecide: false, canAct: true };
    await open(answer(preview({ marginWarning: warn([low]) })));
    expect(tick()).toBeNull();
    expect(text()).toContain("An owner or admin has to approve this.");
    expect(text()).toContain("Ask an owner or admin to open this one.");
    expect(btn("Add a limit")).toBeUndefined();
    expect(approveBtn().disabled).toBe(true);
  });

  it("AI not working: the api's own words, nothing else claimed", async () => {
    await open({ kind: "refused", sessionId: "s1", code: "ai_error", message: "Peakhour can't read longer descriptions right now. Nothing was charged.", retryable: true });
    expect(container.querySelector("[data-slot=composer-ai-down]")!.textContent).toContain("can't read longer descriptions");
    expect(container.querySelector("[data-slot=composer-refused]")).toBeNull();
  });

  it("started: Live, with what was given read from the budget card", async () => {
    h.budget = { ...h.budget, data: { storeCurrency: "INR", storeDecimals: 2, budget: { unreadable: null, freeMinor: 50000, offers: [{ campaignId: "c1", givenMinor: 0, limitMinor: 250000 }] } } };
    await open(answer());
    approveAnswers({ approved: true, charged: true, peaks: 25, start: { approved: true, liveState: "live", campaignId: "c1", recommendationId: "r1" } });
    await confirmApprove();
    const card = container.querySelector("[data-slot=composer-started]")!;
    expect(card.textContent).toContain("Live");
    expect(card.textContent).toContain("Shoppers get the full 10% at checkout.");
    expect(card.textContent).toContain("Given so far INR 0.00 of INR 2500.00");
    expect(card.textContent).toContain("Your offer budget has INR 500.00 free.");
  });

  it("started: a figure that could not be read is said, with a retry, never 0", async () => {
    h.budget = { ...h.budget, isError: true, data: undefined };
    await open(answer());
    approveAnswers({ approved: true, start: { approved: true, liveState: "live", campaignId: "c1", recommendationId: "r1" } });
    await confirmApprove();
    const card = container.querySelector("[data-slot=composer-started]")!;
    expect(card.textContent).toContain("couldn't be read");
    expect(card.textContent).not.toContain("Given so far");
    expect(btn("Try again")).toBeDefined();
  });
});

describe("the choices", () => {
  it("each press is a refine of the open offer", async () => {
    await open(answer());
    await click(btn("20%")!);
    expect(h.refine.mutate).toHaveBeenLastCalledWith({ sessionId: "s1", depthPercent: 20 }, expect.anything());
    await click(btn("7 days")!);
    expect(h.refine.mutate).toHaveBeenLastCalledWith({ sessionId: "s1", durationHours: 168 }, expect.anything());
  });

  it("changes the offer's limit, and adds a limit per order", async () => {
    await open(answer());
    await click(btn("Change")!);
    await setValue(container.querySelector("#offer-edit-limit-for-this-offer") as HTMLInputElement, "1,500");
    await click(btn("Save")!);
    expect(h.refine.mutate).toHaveBeenLastCalledWith({ sessionId: "s1", spendLimitMinor: 150000 }, expect.anything());
    await click(btn("Add a limit")!);
    await setValue(container.querySelector("#offer-edit-most-a-shopper-can-save-on-one-order") as HTMLInputElement, "200");
    await click(btn("Save")!);
    expect(h.refine.mutate).toHaveBeenLastCalledWith({ sessionId: "s1", capMinor: 20000 }, expect.anything());
  });

  it("an offer with a cap from before still shows it", async () => {
    await open(answer(preview({ terms: { currency: "INR", capMinor: 12000 }, capSource: "derived" })));
    expect(text()).toContain("At most INR 120.00 off one order. I set the cash limit from your offer budget.");
  });
});

describe("the tick", () => {
  const warned = () => preview({ marginWarning: warn([low]) });
  it("is sent with the approval, and only when ticked", async () => {
    await open(answer(warned()));
    await click(tick()!);
    await confirmApprove();
    expect(h.approve.mutate).toHaveBeenCalledWith(expect.objectContaining({ sessionId: "s1", approveLowMargin: true }), expect.anything());
  });

  it("is not sent on a preview with no warning", async () => {
    await open(answer());
    await confirmApprove();
    expect(h.approve.mutate.mock.calls[0]![0]).not.toHaveProperty("approveLowMargin");
  });

  it("clears when the preview changes", async () => {
    await open(answer(warned()));
    await click(tick()!);
    refineAnswers(answer(warned()));
    await click(btn("20%")!);
    expect(tick()!.checked).toBe(false);
    expect(approveBtn().disabled).toBe(true);
  });

  it("PREVIEW_CHANGED shows the new preview and asks again", async () => {
    await open(answer(warned()));
    await click(tick()!);
    const next = preview({ marginWarning: warn([loss]) });
    approveFails(new ApiError("PREVIEW_CHANGED", "The numbers changed since your preview.", 409, undefined, { preview: next, refine }));
    await confirmApprove();
    expect(text()).toContain("You would lose money");
    expect(text()).toContain("The numbers changed since your preview.");
    expect(tick()!.checked).toBe(false);
    expect(approveBtn().disabled).toBe(true);
  });
});

describe("over budget", () => {
  const budget = { freeMinor: 300000, oneOrderMinor: 360000, totalMinor: 1000000, raiseToOneMinor: 1060000, raiseToThreeMinor: 1780000, canRaise: true };
  const refused = { kind: "refused", sessionId: "s1", code: "over_budget", message: "over", retryable: true, budget };
  const raisedPreview = () => answer(preview({ spend: { ...spend, budgetTotalMinor: 1780000 } }));

  it("offers the api's two totals, says it is saved only on approval, and sends the raise on every refine and on approve", async () => {
    await open(refused);
    expect(text()).toContain("Your offer budget has INR 3000.00 free, and one order of this offer takes INR 3600.00.");
    expect(text()).toContain("saved only when you approve");
    expect(btn("Raise to INR 10600.00 · 1 order")).toBeDefined();
    refineAnswers(raisedPreview());
    await click(btn("Raise to INR 17800.00 · about 3 orders")!);
    expect(h.refine.mutate).toHaveBeenLastCalledWith({ sessionId: "s1", raiseBudgetToMinor: 1780000 }, expect.anything());
    expect(text()).toContain("Your offer budget will be INR 17800.00 once you approve this offer.");
    await click(btn("7 days")!);
    expect(h.refine.mutate).toHaveBeenLastCalledWith({ sessionId: "s1", durationHours: 168, raiseBudgetToMinor: 1780000 }, expect.anything());
    await confirmApprove();
    expect(h.approve.mutate).toHaveBeenCalledWith(expect.objectContaining({ raiseBudgetToMinor: 1780000 }), expect.anything());
  });

  it("a refused change is sent again with the raise", async () => {
    await open(answer());
    refineAnswers(refused);
    await click(btn("50%")!);
    refineAnswers(raisedPreview());
    await click(btn("about 3 orders")!);
    expect(h.refine.mutate).toHaveBeenLastCalledWith({ sessionId: "s1", depthPercent: 50, raiseBudgetToMinor: 1780000 }, expect.anything());
  });

  it("refused at approval: the same buttons, and Approve is off", async () => {
    await open(answer());
    approveFails(new ApiError("over_budget", "The budget is used up.", 422, undefined, { budget }));
    await confirmApprove();
    expect(btn("about 3 orders")).toBeDefined();
    expect(text()).toContain("not set yet");
    expect(approveBtn().disabled).toBe(true);
    expect(text()).toContain("Raise the budget first.");
  });

  it("someone who is not an owner or admin is told who to ask", async () => {
    h.access = { known: true, canDecide: false, canAct: true };
    await open(refused);
    expect(btn("Raise to")).toBeUndefined();
    expect(text()).toContain("Ask an owner or admin to raise the budget.");
  });

  it("the api saying canRaise false hides the buttons too", async () => {
    await open({ ...refused, budget: { ...budget, canRaise: false } });
    expect(btn("Raise to")).toBeUndefined();
  });
});
