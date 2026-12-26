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
  noZone: false,
  active: { data: { ids: ["111", "222"], complete: true } as unknown, isError: false, isFetching: false, refetch: vi.fn() },
  groups: { data: undefined as unknown, isError: false, error: null as unknown, isFetching: false, refetch: vi.fn() },
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/hooks/use-can-decide-prices", () => ({ useCommerceAccess: () => h.access }));
vi.mock("@/hooks/use-commerce-money", () => ({ useCommerceMoney: () => (m: number, c: string) => `${c} ${(m / 100).toFixed(2)}` }));
vi.mock("@/hooks/use-commerce-offers", () => ({ useComposeBlockers: () => ({ data: { canDescribe: true, blockers: [] }, isPending: false }), useComposeGroups: () => h.groups, useComposeTurn: () => h.turn, useComposeRefine: () => h.refine, useComposeApprove: () => h.approve, useComposeAbandon: () => h.abandon, useComposeRequote: () => h.requote, useOffers: () => ({ data: { timezone: "Asia/Kolkata", offers: [] } }), useCurrentBusinessId: () => h.curBiz, useOffersWhileSettingUp: () => ({ data: undefined, refetch: undefined, dataUpdatedAt: 0 }), useDismissOfferIdea: () => ({ mutate: vi.fn(), isPending: false }), useChangeOfferLimit: () => ({ mutate: vi.fn(), reset: vi.fn(), isPending: false, isError: false }) }));
vi.mock("@/hooks/use-own-offer-budget", () => ({ useOwnOfferBudget: () => h.budget, useSetOwnOfferBudget: () => ({ mutate: vi.fn(), reset: vi.fn(), isPending: false, isError: false }) }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatDate: (iso: string) => `d:${iso.slice(0, 10)}`, formatDateOrNull: (iso: string) => (h.noZone ? null : `d:${iso.slice(0, 10)}`), formatNumber: (n: number) => String(n) }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ path: (p: string) => p, merchantId: "m1" }) }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" } }) }));
vi.mock("next/link", () => ({ default: (p: { href: string; children: unknown; className?: string; target?: string }) => <a href={p.href} target={p.target} className={p.className}>{p.children as never}</a> }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), warning: vi.fn() } }));

vi.mock("@/hooks/use-commerce-catalog", () => ({ useActiveProductIds: () => h.active }));
vi.mock("@/components/growth-campaign/setting-editors/products-editor", () => ({ ProductPicker: (p: { max?: number; onChange: (v: string[]) => void }) => <button type="button" onClick={() => p.onChange(["111", "222"])}>pick two of {p.max}</button> }));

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
const loss = { productId: "p1", title: "Small spice hamper", marginPct: -13, priceMinor: 300000, offerPriceMinor: 150000, keepMinor: -20000, detail: "Small spice hamper would sell below cost." };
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
  h.noZone = false;
  h.access = { known: true, canDecide: true, canAct: true };
  h.turn = { mutateAsync: vi.fn(), isPending: false };
  h.refine = { mutate: vi.fn(), isPending: false };
  h.approve = { mutate: vi.fn(), isPending: false };
  h.abandon = { mutate: vi.fn() };
  h.groups = { data: undefined, isError: false, error: null, isFetching: false, refetch: vi.fn() };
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
    expect(text()).toContain("Small spice hamper would sell below cost.");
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

// E3 (api#2833): shapes are the api's `groups` route and preview fields.
const groups = [{ id: "g-1", kind: "product_type", label: "Gift hampers", productCount: 4 }, { id: "g-2", kind: "collection", label: "Wedding hampers", productCount: 1 }];
const withGroups = () => { h.groups = { ...h.groups, data: { groups } }; };
const start = () => act(() => root.render(<OfferComposer />));
const kept = (id: string, title: string, margin: number | null, keepMinor: number | null) => ({ ...product(id, title, margin), keepMinor, costMinor: keepMinor === null ? null : 60000 });

describe("product group chips", () => {
  it("sends the chip with the discount and length shown, with nothing typed", async () => {
    withGroups();
    h.turn.mutateAsync = vi.fn(async () => answer());
    await start();
    expect(btn("Gift hampers")!.textContent).toBe("Gift hampers4");
    expect(text()).not.toContain("pick a date");
    await click(btn("Wedding hampers")!);
    await click(btn("20%")!);
    await click(btn("7 days")!);
    expect(h.turn.mutateAsync).not.toHaveBeenCalled();
    await click(btn("Show me the offer")!);
    expect(h.turn.mutateAsync).toHaveBeenCalledWith({ group: "g-2", depthPercent: 20, durationHours: 168 });
  });

  it("a typed sentence is sent as a sentence, until a chip is pressed again", async () => {
    withGroups();
    h.turn.mutateAsync = vi.fn(async () => ({ kind: "choose", sessionId: "s1", message: "Which?", choose: [] }));
    await start();
    // a chip pressed first: typing afterwards still wins
    await click(btn("Gift hampers")!);
    await setValue(container.querySelector("textarea")!, "10% off tea");
    await click(btn("Show me the offer")!);
    expect(h.turn.mutateAsync).toHaveBeenLastCalledWith({ text: "10% off tea" });
    h.turn.mutateAsync = vi.fn(async () => ({ kind: "choose", sessionId: "s2", message: "Which?", choose: [] }));
    // which products: the chips are still there, and a press sends them as a new offer
    await click(btn("Gift hampers")!);
    await click(btn("Show me the offer")!);
    expect(h.turn.mutateAsync).toHaveBeenLastCalledWith({ group: "g-1", depthPercent: 10, durationHours: 120 });
    expect(h.abandon.mutate).toHaveBeenCalledWith({ sessionId: "s1" });
  });

  it("with an offer open, another chip starts a new offer at the discount and length shown", async () => {
    withGroups();
    await open(answer());
    h.turn.mutateAsync = vi.fn(async () => ({ ...answer(preview({ sessionId: "s2" })), sessionId: "s2" }));
    await click(btn("Wedding hampers")!);
    expect(h.abandon.mutate).toHaveBeenCalledWith({ sessionId: "s1" });
    expect(h.turn.mutateAsync).toHaveBeenLastCalledWith({ group: "g-2", depthPercent: 10, durationHours: 120 });
  });

  it("AI not working: the chips are there to pick from", async () => {
    withGroups();
    await open({ kind: "refused", sessionId: "s1", code: "ai_error", message: "Can't read that.", retryable: true });
    expect(btn("Gift hampers")).toBeDefined();
  });

  it("a failed read says so with a retry; an api without the route shows nothing", async () => {
    h.groups = { ...h.groups, isError: true, error: new ApiError("UNREADABLE", "x", 503) };
    await start();
    expect(text()).toContain("Your product groups couldn't be read.");
    await click(btn("Try again")!);
    expect(h.groups.refetch).toHaveBeenCalled();
    h.groups = { ...h.groups, error: new ApiError("NOT_FOUND", "x", 404) };
    await start();
    expect(container.querySelector("[data-slot=composer-picks]")).toBeNull();
    expect(text()).not.toContain("couldn't be read");
  });
});

describe("what the merchant keeps", () => {
  it("the tile is the lowest of the api's figures, and a null row is Not known", async () => {
    await open(answer(preview({ products: [kept("p1", "Small spice hamper", 44, 48000), kept("p2", "Grand spice hamper", null, null)], beforePaymentFees: true })));
    expect(text()).toContain("You keep at least");
    expect(text()).toContain("INR 480.00 on each");
    expect(text()).toContain("lowest margin 44%, before payment fees; some costs are missing");
    const cells = [...container.querySelectorAll("tbody tr")].map((r) => [...r.querySelectorAll("td")[3]!.childNodes].filter((n) => !(n as Element).getAttribute?.("aria-hidden")).map((n) => n.textContent).join(""));
    expect(cells).toEqual(["INR 480.00", "Not known"]);
  });

  it("says nothing about fees unless the api does, and keeps the margin tile when every keep is null", async () => {
    await open(answer(preview({ products: [kept("p1", "Small spice hamper", 44, null)], beforePaymentFees: false })));
    expect(text()).toContain("Lowest margin");
    expect(text()).not.toContain("You keep at least");
    expect(text()).not.toContain("before payment fees");
  });

  it("an older api: no keep column", async () => {
    await open(answer());
    expect([...container.querySelectorAll("th")].map((t) => t.textContent)).not.toContain("You keep on each");
  });

  it("the loss says what it costs when the api gives it, else the api's sentence", async () => {
    await open(answer(preview({ marginWarning: warn([{ ...loss, costMinor: 170000 }]) })));
    expect(text()).toContain("it sells for INR 1500.00 and costs you INR 1700.00, so each one loses INR 200.00.");
    act(() => root.unmount());
    root = createRoot(container);
    await open(answer(preview({ marginWarning: warn([{ ...loss, costMinor: null, detail: "The api says why." }]) })));
    expect(text()).toContain("The api says why.");
    expect(text()).not.toContain("costs you");
  });
});

describe("too large a group, and another option's keep", () => {
  it("a too-large group is focusable, says its count and why, and is never picked", async () => {
    h.groups = { ...h.groups, data: { maxProducts: 20, groups: [{ id: "g-big", kind: "collection", label: "All teas", productCount: 84, tooLarge: true }, ...groups] } };
    h.turn.mutateAsync = vi.fn(async () => answer());
    await start();
    const big = btn("All teas")!;
    expect(big.textContent).toBe("All teas84");
    expect(big.disabled).toBe(false);
    expect(big.getAttribute("aria-disabled")).toBe("true");
    expect(document.getElementById(big.getAttribute("aria-describedby")!)!.textContent).toContain("one offer takes up to 20 products");
    await click(big);
    await click(btn("Show me the offer")!);
    expect(h.turn.mutateAsync).toHaveBeenCalledWith({ group: "g-1", depthPercent: 10, durationHours: 120 });
  });

  it("says which option the keep and margin belong to, only when the api names one", async () => {
    await open(answer(preview({ products: [{ ...kept("p1", "Small spice hamper", 44, 48000), keepOption: { title: "Large", priceMinor: 200000, finalPriceMinor: 180000 } }, kept("p2", "Grand spice hamper", 37, 30000)] })));
    const rows = [...container.querySelectorAll("tbody tr")];
    expect(rows[0]!.textContent).toContain("Large: sells for INR 1800.00 with the offer");
    expect(rows[1]!.textContent).not.toContain("sells for");
  });
});

describe("review of the Shopify screens, where it applies here", () => {
  const budget = { freeMinor: 300000, oneOrderMinor: 360000, totalMinor: 1000000, raiseToOneMinor: 1060000, raiseToThreeMinor: 1780000, canRaise: true };
  const refused = { kind: "refused", sessionId: "s1", code: "over_budget", message: "over", retryable: true, budget };

  it("a refused change can be put aside and the offer approved as it was", async () => {
    await open(answer());
    refineAnswers(refused);
    await click(btn("50%")!);
    expect(container.querySelector("[data-slot=composer-preview]")).toBeNull();
    await click(btn("Keep the offer as it was")!);
    expect(approveBtn().disabled).toBe(false);
    await confirmApprove();
    expect(h.approve.mutate.mock.calls[0]![0]).not.toHaveProperty("raiseBudgetToMinor");
  });

  it("a second change while the first stands refused keeps both, and the raise sends both", async () => {
    await open(answer());
    refineAnswers(refused);
    await click(btn("50%")!);
    await click(btn("14 days")!);
    expect(h.refine.mutate).toHaveBeenLastCalledWith({ sessionId: "s1", depthPercent: 50, durationHours: 336 }, expect.anything());
    await click(btn("about 3 orders")!);
    expect(h.refine.mutate).toHaveBeenLastCalledWith({ sessionId: "s1", depthPercent: 50, durationHours: 336, raiseBudgetToMinor: 1780000 }, expect.anything());
  });

  it("a discount typed before there is an offer is the one sent", async () => {
    withGroups();
    h.turn.mutateAsync = vi.fn(async () => answer());
    await start();
    await setValue(container.querySelector("#offer-own-depth") as HTMLInputElement, "35");
    await click(btn("Show me the offer")!);
    expect(h.turn.mutateAsync).toHaveBeenCalledWith({ group: "g-1", depthPercent: 35, durationHours: 120 });
  });

  it("a chip whose offer failed is what the next press sends", async () => {
    withGroups();
    await open(answer());
    h.turn.mutateAsync = vi.fn(async () => { throw new ApiError("INTERNAL", "We could not do that.", 500); });
    await click(btn("Wedding hampers")!);
    // the offer on screen stays as it was, with the chips unchanged; the same chip sends the same thing again
    expect(approveBtn()).toBeDefined();
    expect(h.abandon.mutate).not.toHaveBeenCalled();
    expect(btn("Wedding hampers")!.getAttribute("aria-pressed")).toBe("false");
    await click(btn("Wedding hampers")!);
    expect(h.turn.mutateAsync).toHaveBeenLastCalledWith({ group: "g-2", depthPercent: 10, durationHours: 120 });
    expect(h.turn.mutateAsync).toHaveBeenCalledTimes(2);
  });

  it("a length that is not whole days is said in hours", async () => {
    await open(answer(preview({ window: { startsAt: null, endsAt: null, durationHours: 60, read: null } })));
    expect(text()).toContain("or in 60 hours");
    expect(text()).not.toContain("or in 3 days");
  });
});

describe("review round 1", () => {
  const budget = { freeMinor: 300000, oneOrderMinor: 360000, totalMinor: 1000000, raiseToOneMinor: 1060000, raiseToThreeMinor: 1780000, canRaise: true };
  const over = { kind: "refused", sessionId: "s1", code: "over_budget", message: "over", retryable: true, budget };
  const belowFloor = { kind: "refused", sessionId: "s1", code: "below_floor", message: "That is too deep.", retryable: true };
  const at = (depth: number, extra: Record<string, unknown> = {}) => answer(preview({ depthPercent: depth, title: `${depth}% off hampers`, ...extra }));
  const own = () => container.querySelector("#offer-own-depth") as HTMLInputElement;

  it("1: typing on an open offer that is over budget sends nothing until Use", async () => {
    await open(over);
    await setValue(own(), "1");
    await setValue(own(), "15");
    expect(h.refine.mutate).not.toHaveBeenCalled();
    await click(btn("Use")!);
    expect(h.refine.mutate).toHaveBeenLastCalledWith({ sessionId: "s1", depthPercent: 15 }, expect.anything());
  });

  it("2: after a saved change, a refused fresh price brings back that change, not an older one", async () => {
    await open(at(10, { price: { peaks: 25, free: false, token: "a", expiresAt: Date.now() + 600_000 } }));
    refineAnswers(belowFloor);
    await click(btn("50%")!);
    refineAnswers(at(20, { price: { peaks: 25, free: false, token: "b", expiresAt: Date.now() - 1000 } }));
    await click(btn("20%")!);
    h.requote.mutate = vi.fn((_i: unknown, o: { onSuccess: (x: unknown) => void }) => o.onSuccess(belowFloor));
    await click(btn("Get a fresh price")!);
    await click(btn("Keep the offer as it was")!);
    expect(container.querySelector("h2")!.textContent).toBe("20% off hampers");
  });

  it("2: a change that may have been saved turns Approve off until the offer is read again", async () => {
    await open(at(10));
    h.refine.mutate = vi.fn((_i: unknown, o: { onError: (x: unknown) => void }) => o.onError(new ApiError("COPY_FAILED_CHECK", "Not shown.", 409)));
    await click(btn("20%")!);
    expect(approveBtn().disabled).toBe(true);
    h.requote.mutate = vi.fn((_i: unknown, o: { onSuccess: (x: unknown) => void }) => o.onSuccess(at(20)));
    await click(btn("Check the offer again")!);
    expect(approveBtn().disabled).toBe(false);
    // a plain refusal saved nothing: the offer on screen stays approvable
    h.refine.mutate = vi.fn((_i: unknown, o: { onError: (x: unknown) => void }) => o.onError(new ApiError("BAD_DEPTH", "No.", 400)));
    await click(btn("5%")!);
    expect(approveBtn().disabled).toBe(false);
  });

  it("3: a change refused for another reason keeps the offer's own choices", async () => {
    withGroups();
    await open(answer());
    await click(btn("Wedding hampers")!);
    refineAnswers(belowFloor);
    await click(btn("50%")!);
    await click(btn("Gift hampers")!);
    expect(h.turn.mutateAsync).toHaveBeenLastCalledWith({ group: "g-1", depthPercent: 10, durationHours: 120 });
    expect(container.textContent).toContain("1 of 1 in this offer");
  });

  it("4: a later start is said, never 'when you approve'", async () => {
    await open(answer(preview({ window: { startsAt: new Date(Date.now() + 5 * 86_400_000).toISOString(), endsAt: null, durationHours: 120, read: null } })));
    expect(container.querySelector("[data-slot=composer-starts]")!.textContent).toContain("Starts on d:");
    expect(text()).not.toContain("starts when you approve");
    expect(text()).not.toContain("It goes live in your store");
  });

  it("5: an unreadable budget with no currency says so and offers a retry", async () => {
    h.budget = { ...h.budget, data: undefined, isError: true };
    await open(over);
    expect(text()).toContain("Your offer budget couldn't be read, so it can't be raised here just now.");
    await click(btn("Try again")!);
    expect(h.budget.refetch).toHaveBeenCalled();
  });

  it("6: found already approved while a refusal is shown, it says so and gives a way on", async () => {
    await open(answer());
    refineAnswers(belowFloor);
    await click(btn("50%")!);
    h.refine.mutate = vi.fn((_i: unknown, o: { onError: (x: unknown) => void }) => o.onError(new ApiError("SESSION_CLOSED", "Closed.", 409, undefined, { status: "composed", recommendationId: "r1" })));
    await click(btn("20%")!);
    expect(container.querySelector("[data-slot=composer-already-saved]")).not.toBeNull();
    await click(btn("Describe another offer")!);
    expect(container.querySelector("[data-slot=composer-already-saved]")).toBeNull();
    expect(h.abandon.mutate).not.toHaveBeenCalled();
  });

  it("7: 'a full N%' is said only of a plain percentage off", async () => {
    await open(answer(preview({ offerKind: "bogo" })));
    expect(text()).not.toContain("a full 10%");
    expect(text()).not.toContain("Everyone gets the full");
  });

  it("8: with no group that can be sent there are no dead chips, only the notice", async () => {
    h.groups = { ...h.groups, isError: true, error: new ApiError("UNREADABLE", "x", 503) };
    await start();
    expect(text()).toContain("Your product groups couldn't be read.");
    expect(btn("20%")).toBeUndefined();
    h.groups = { ...h.groups, isError: false, error: null, data: { maxProducts: 20, groups: [{ id: "g-big", kind: "collection", label: "All teas", productCount: 84, tooLarge: true }] } };
    await start();
    expect(btn("All teas")).toBeDefined();
    expect(btn("20%")).toBeUndefined();
  });

  it("9: limits that cannot be changed because the budget read failed say so", async () => {
    h.budget = { ...h.budget, data: undefined, isError: true };
    await open(answer());
    expect(container.querySelector("[data-slot=composer-limits-unread]")!.textContent).toContain("couldn't be read");
    await click(btn("Try again")!);
    expect(h.budget.refetch).toHaveBeenCalled();
  });

  it("other products are added from the Console's picker, once there is a preview", async () => {
    await open({ ...answer(), refine: { ...refine, addProducts: { accepts: "addProductIds", max: 20 } } });
    await click(btn("Choose other products")!);
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    await click(btn("pick two of 20")!);
    await click(btn("Add to this offer")!);
    expect(h.refine.mutate).toHaveBeenLastCalledWith({ sessionId: "s1", addProductIds: ["111", "222"] }, expect.anything());
  });
});

describe("review round 2", () => {
  const withGroups2 = () => { h.groups = { ...h.groups, data: { maxProducts: 20, groups: [{ id: "g-1", kind: "collection", label: "Gift hampers", productCount: 4 }, { id: "g-2", kind: "collection", label: "Wedding hampers", productCount: 3 }] } }; };
  const start = () => act(() => root.render(<OfferComposer />));
  const box = () => container.querySelector("textarea")!;
  const own = () => container.querySelector("#offer-own-depth") as HTMLInputElement;
  const pressed = (label: string) => btn(label)!.getAttribute("aria-pressed");
  const second = (over: Record<string, unknown> = {}) => ({ kind: "preview", sessionId: "s2", preview: preview({ sessionId: "s2", title: "Second offer", ...over }), refine });
  const DAY = 86_400_000;
  const later = (from: string, days: number, hours = days * 24) => ({ window: { startsAt: from, endsAt: new Date(Date.parse(from) + hours * 3_600_000).toISOString(), durationHours: hours, read: null } });
  // midnight in the store's zone (Asia/Kolkata) on 2027-01-05
  const JAN5 = "2027-01-04T18:30:00.000Z";
  const overBudget = { kind: "refused", sessionId: "s1", code: "over_budget", message: "That needs a bigger budget.", retryable: false, storeCurrency: "INR", budget: { canRaise: true, freeMinor: 100000, oneOrderMinor: 300000, totalMinor: 200000, raiseToOneMinor: 600000, raiseToThreeMinor: 900000 } };
  const belowFloor2 = { kind: "refused", sessionId: "s1", code: "below_floor", message: "Too deep.", retryable: false };

  it("1: a start of now, on a page opened ten minutes earlier, starts when you approve", async () => {
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-27T10:00:00Z"));
    try {
      await start();
      clock.mockReturnValue(Date.parse("2026-12-27T10:10:00Z"));
      h.turn.mutateAsync = vi.fn(async () => answer(preview(later("2026-12-27T10:10:00.000Z", 5))));
      await setValue(box(), "10% off");
      await click(btn("Show me the offer")!);
      expect(text()).toContain("starts when you approve");
      expect(text()).not.toContain("Starts on");
    } finally {
      clock.mockRestore();
    }
  });

  it("2: a refused fresh price keeps the last preview's choices and group", async () => {
    withGroups2();
    await start();
    h.turn.mutateAsync = vi.fn(async () => answer(preview({ depthPercent: 20, price: { peaks: 25, free: false, token: "tok", expiresAt: Date.now() - 1000 } })));
    await click(btn("Wedding hampers")!);
    await click(btn("Show me the offer")!);
    h.requote.mutate = vi.fn((_i: unknown, o: { onSuccess: (x: unknown) => void }) => o.onSuccess(belowFloor2));
    await click(btn("Get a fresh price")!);
    expect(text()).toContain("Too deep.");
    expect(pressed("Wedding hampers")).toBe("true");
    expect(pressed("Gift hampers")).toBe("false");
    expect(pressed("20%")).toBe("true");
    expect(pressed("5 days")).toBe("true");
  });

  it("3: a cleared own discount falls back to the chip, an invalid one blocks, and a chip clears the box", async () => {
    withGroups2();
    await start();
    h.turn.mutateAsync = vi.fn(async () => answer());
    await click(btn("20%")!);
    await setValue(own(), "15");
    await setValue(own(), "1");
    await setValue(own(), "");
    await setValue(own(), "150");
    expect(btn("Show me the offer")!.disabled).toBe(true);
    expect(text()).toContain("Enter a whole number from 1 to 99.");
    await click(btn("10%")!);
    expect(own().value).toBe("");
    expect(btn("Show me the offer")!.disabled).toBe(false);
    await click(btn("20%")!);
    await setValue(own(), "15");
    await setValue(own(), "");
    await click(btn("Show me the offer")!);
    expect(h.turn.mutateAsync).toHaveBeenCalledWith({ group: "g-1", depthPercent: 20, durationHours: 120 });
  });

  it("4: another length keeps the picked start date, counted in calendar days", async () => {
    await open(answer(preview(later(JAN5, 5))));
    await click(btn("7 days")!);
    expect(h.refine.mutate.mock.calls[0]![0]).toEqual({ sessionId: "s1", windowWords: "2027-01-05 to 2027-01-11" });
  });

  it("4: with no picked date a length is sent as a length", async () => {
    await open(answer());
    await click(btn("7 days")!);
    expect(h.refine.mutate.mock.calls[0]![0]).toEqual({ sessionId: "s1", durationHours: 168 });
  });

  it("4: another group says the picked date was removed", async () => {
    withGroups2();
    await open(answer(preview(later(JAN5, 5))));
    h.turn.mutateAsync = vi.fn(async () => second());
    await click(btn("Wedding hampers")!);
    expect(container.querySelector("[data-slot=composer-date-removed]")!.textContent).toContain("The start date you picked was removed.");
  });

  it("five days across a clock change are still 5 days, counted from the later start", async () => {
    await open(answer(preview(later(JAN5, 5, 119))));
    expect(pressed("5 days")).toBe("true");
    expect(text()).toContain("or 5 days after it starts");
    expect(text()).not.toContain("119");
  });

  it("5: a refused add keeps the picks and the picker, a successful one closes it", async () => {
    await open({ ...answer(), refine: { ...refine, addProducts: { max: 20 } } });
    await click(btn("Choose other products")!);
    await act(async () => {});
    await click(btn("pick two of 20")!);
    h.refine.mutate = vi.fn((_i: unknown, o: { onError: (x: unknown) => void }) => o.onError(new ApiError("PRODUCTS_NOT_FOUND", "1 could not be added.", 422)));
    await click(btn("Add to this offer")!);
    expect(btn("Add to this offer")!.disabled).toBe(false);
    refineAnswers({ ...answer(), refine: { ...refine, addProducts: { max: 20 } } });
    await click(btn("Add to this offer")!);
    expect(btn("Add to this offer")).toBeUndefined();
  });

  it("6: a typed sentence can still be sent after a group chip", async () => {
    withGroups2();
    await open(answer());
    await setValue(box(), "buy one get one on tea");
    h.turn.mutateAsync = vi.fn(async () => second());
    await click(btn("Wedding hampers")!);
    await click(btn("Use the sentence")!);
    await click(btn("Show me the offer")!);
    expect(h.turn.mutateAsync).toHaveBeenLastCalledWith({ text: "buy one get one on tea" });
  });

  it("6: nor is it marked sent when the group fails", async () => {
    withGroups2();
    await open(answer());
    await setValue(box(), "buy one get one on tea");
    h.turn.mutateAsync = vi.fn(async () => { throw new ApiError("INTERNAL", "No.", 500); });
    await click(btn("Wedding hampers")!);
    await click(btn("Use the sentence")!);
    await click(btn("Show me the offer")!);
    expect(h.turn.mutateAsync).toHaveBeenLastCalledWith({ text: "buy one get one on tea" });
  });

  it("7: a refused over-budget change is not carried past a later refusal", async () => {
    await open(answer());
    refineAnswers(overBudget);
    await click(btn("50%")!);
    refineAnswers(belowFloor2);
    await click(btn("14 days")!);
    refineAnswers(answer());
    await click(btn("7 days")!);
    expect(h.refine.mutate.mock.calls[0]![0]).toEqual({ sessionId: "s1", durationHours: 168 });
  });

  it("7: nor past a definite error", async () => {
    await open(answer());
    refineAnswers(overBudget);
    await click(btn("50%")!);
    h.refine.mutate = vi.fn((_i: unknown, o: { onError: (x: unknown) => void }) => o.onError(new ApiError("BAD_WINDOW", "No.", 400)));
    await click(btn("14 days")!);
    refineAnswers(answer());
    await click(btn("7 days")!);
    expect(h.refine.mutate.mock.calls[0]![0]).toEqual({ sessionId: "s1", durationHours: 168 });
  });

  const closedAs = async (details: Record<string, unknown>) => {
    // no preview was ever on screen: refused at once, then found closed on the raise
    await open(overBudget);
    h.refine.mutate = vi.fn((_i: unknown, o: { onError: (x: unknown) => void }) => o.onError(new ApiError("SESSION_CLOSED", "Closed.", 409, undefined, details)));
    await click(btn("Raise to")!);
  };

  it("8: a repair offers the finish step", async () => {
    await closedAs({ status: "composed", repairable: true });
    approveAnswers({ approved: true });
    await click(btn("Finish this offer")!);
    expect(h.approve.mutate.mock.calls[0]![0]).toMatchObject({ sessionId: "s1", quoteToken: null });
  });

  it("8: a terminal one says it can't be finished", async () => {
    await closedAs({ status: "composed", repairable: false });
    expect(text()).toContain("This offer can't be finished.");
    expect(text()).not.toContain("already approved and saved");
    expect(btn("Finish this offer")).toBeUndefined();
  });

  it("9: the open offer stays until the new one arrives, then is closed", async () => {
    withGroups2();
    await open(answer());
    let arrive!: (a: unknown) => void;
    h.turn.mutateAsync = vi.fn(() => new Promise((r) => { arrive = r; }));
    await click(btn("Wedding hampers")!);
    expect(container.querySelector("[data-slot=composer-preview]")).not.toBeNull();
    expect(h.abandon.mutate).not.toHaveBeenCalled();
    await act(async () => arrive(second()));
    expect(text()).toContain("Second offer");
    expect(h.abandon.mutate).toHaveBeenCalledWith({ sessionId: "s1" });
    expect(h.abandon.mutate).toHaveBeenCalledTimes(1);
  });

  it("9: a group that is refused or fails leaves the open offer", async () => {
    withGroups2();
    await open(answer());
    h.turn.mutateAsync = vi.fn(async () => ({ ...belowFloor2, sessionId: "s2" }));
    await click(btn("Wedding hampers")!);
    expect(text()).toContain("Too deep.");
    expect(approveBtn()).toBeDefined();
    expect(h.abandon.mutate).toHaveBeenCalledWith({ sessionId: "s2" });
    expect(h.abandon.mutate).not.toHaveBeenCalledWith({ sessionId: "s1" });
  });

  it("9: a group that needs a bigger budget holds the old offer, which can be kept", async () => {
    withGroups2();
    await open(answer());
    h.turn.mutateAsync = vi.fn(async () => ({ ...overBudget, sessionId: "s2" }));
    await click(btn("Wedding hampers")!);
    expect(h.abandon.mutate).not.toHaveBeenCalled();
    await click(btn("Keep the offer as it was")!);
    expect(h.abandon.mutate).toHaveBeenCalledWith({ sessionId: "s2" });
    expect(approveBtn()).toBeDefined();
  });

  it("9: leaving while the old offer is held closes both", async () => {
    withGroups2();
    await open(answer());
    h.turn.mutateAsync = vi.fn(async () => ({ ...overBudget, sessionId: "s2" }));
    await click(btn("Wedding hampers")!);
    act(() => root.unmount());
    expect(h.abandon.mutate).toHaveBeenCalledWith({ sessionId: "s1" });
    expect(h.abandon.mutate).toHaveBeenCalledWith({ sessionId: "s2" });
    root = createRoot(container);
  });
});

describe("browser check", () => {
  const groups2 = () => { h.groups = { ...h.groups, data: { maxProducts: 20, groups: [{ id: "g-1", kind: "collection", label: "Gift hampers", productCount: 4 }, { id: "g-2", kind: "collection", label: "Wedding hampers", productCount: 3 }, { id: "g-3", kind: "collection", label: "Everything in the festive season catalogue", productCount: 412, tooLarge: true }] } }; };
  const start = () => act(() => root.render(<OfferComposer />));
  const box = () => container.querySelector("textarea")!;
  const lead = () => container.querySelector("[data-slot=composer-picks-lead]");
  const onChips = () => [...container.querySelectorAll("[data-slot=composer-picks] [aria-pressed=true]")].map((b) => b.textContent);
  const over = { kind: "refused", sessionId: "s1", code: "over_budget", message: "Too small.", retryable: false, storeCurrency: "INR", budget: { canRaise: true, freeMinor: 100000, oneOrderMinor: 300000, totalMinor: 200000, raiseToOneMinor: 600000, raiseToThreeMinor: 900000 } };
  const announce = () => container.querySelector("[data-slot=composer-announce]")!.textContent;
  const openDates = async () => { await click(btn("pick a date")!); return [...container.querySelectorAll("input[type=date]")] as HTMLInputElement[]; };

  it("1: the last thing touched leads and the screen says so, both ways, and hands back", async () => {
    groups2();
    await start();
    h.turn.mutateAsync = vi.fn(async () => answer());
    await setValue(box(), "30% off winter coats");
    expect(onChips()).toEqual([]);
    expect(lead()).toBeNull();
    await click(btn("20%")!);
    expect(lead()!.textContent).toBe("Using your picks, not the sentence above.");
    expect(onChips()).toContain("20%");
    await click(btn("Use the sentence")!);
    expect(lead()).toBeNull();
    expect(onChips()).toEqual([]);
    expect(box().value).toBe("30% off winter coats");
    expect(document.activeElement).toBe(box());
    await click(btn("Show me the offer")!);
    expect(h.turn.mutateAsync).toHaveBeenCalledWith({ text: "30% off winter coats" });
  });

  it("1: a chip first, then words: the words lead", async () => {
    groups2();
    await start();
    h.turn.mutateAsync = vi.fn(async () => answer());
    await click(btn("20%")!);
    await setValue(box(), "tea");
    expect(onChips()).toEqual([]);
    expect(lead()).toBeNull();
    await click(btn("Show me the offer")!);
    expect(h.turn.mutateAsync).toHaveBeenCalledWith({ text: "tea" });
  });

  it("1: a group chip after words takes over, and so does a chip on an open offer", async () => {
    groups2();
    await start();
    await setValue(box(), "tea");
    await click(btn("Wedding hampers")!);
    expect(lead()).not.toBeNull();
    expect(onChips().join(" ")).toContain("Wedding hampers");
    await act(() => root.unmount());
    root = createRoot(container);
    await open(answer());
    await setValue(box(), "tea and coffee");
    expect(onChips()).toEqual([]);
    await click(btn("20%")!);
    expect(lead()).not.toBeNull();
    expect(onChips().length).toBeGreaterThan(0);
  });

  it("2: after a group switch over an offer, the sent sentence is not offered again", async () => {
    groups2();
    await open(answer());
    h.turn.mutateAsync = vi.fn(async () => ({ ...answer(preview({ sessionId: "s2" })), sessionId: "s2" }));
    await click(btn("Wedding hampers")!);
    expect(btn("Show me the offer")).toBeUndefined();
    expect(lead()).toBeNull();
  });

  it("2: with AI down the button sends the picks, not the sentence it could not read", async () => {
    groups2();
    await open({ kind: "refused", sessionId: "s1", code: "ai_error", message: "Can't read that.", retryable: true });
    h.turn.mutateAsync = vi.fn(async () => answer());
    await click(btn("Show me the offer")!);
    expect(h.turn.mutateAsync).toHaveBeenCalledWith({ group: "g-1", depthPercent: 10, durationHours: 120 });
  });

  it("3: each amount in the table is labelled and a negative one cannot break after its sign", async () => {
    await open(answer(preview({ products: [{ ...product("p1", "Small spice hamper", -5), keepMinor: -20000 }] })));
    const cells = [...container.querySelectorAll("tbody tr td")].map((c) => c.textContent);
    expect(cells[1]).toContain("Price");
    expect(cells[2]).toContain("With the offer");
    expect(cells[3]).toContain("You keep on each");
    // the minus of a negative amount is joined to what follows it
    expect(cells[3]).toMatch(/[-\u2212]\u2060/);
  });

  it("4: a zone that cannot be read words the start, never '-'", async () => {
    h.noZone = true;
    await open(answer(preview({ window: { startsAt: "2027-01-04T18:30:00.000Z", endsAt: "2027-01-09T18:30:00.000Z", durationHours: 120, read: null } })));
    expect(text()).toContain("Starts on the date you picked.");
  });

  it("5: a busy chip keeps focus and ignores the press", async () => {
    await open(answer());
    h.refine.isPending = true;
    await act(() => root.render(<OfferComposer />));
    const chip = btn("20%")!;
    expect(chip.disabled).toBe(false);
    expect(chip.getAttribute("aria-disabled")).toBe("true");
    chip.focus();
    await click(chip);
    expect(h.refine.mutate).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(chip);
  });

  it("5: closing the approve dialog returns focus to Approve; after approval it is on the started card", async () => {
    await open(answer());
    await click(approveBtn());
    await act(async () => { btn("Cancel")!.click(); await new Promise((r) => setTimeout(r, 10)); });
    expect(document.activeElement).toBe(approveBtn());
    approveAnswers({ approved: true, start: { approved: true, liveState: "live", campaignId: "c1" } });
    await confirmApprove();
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    expect((document.activeElement as HTMLElement).dataset.slot).toBe("composer-started");
  });

  it("6: a refused change over budget shows what was refused, Raise is the dark button, keep sits below", async () => {
    groups2();
    await open(answer());
    refineAnswers(over);
    await click(btn("20%")!);
    await click(btn("7 days")!);
    expect(onChips()).toEqual(["20%", "7 days"]);
    expect(btn("Show me the offer")).toBeUndefined();
    const panel = container.querySelector("[data-slot=composer-over-budget]")!;
    expect(panel.compareDocumentPosition(btn("Keep the offer as it was")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("6: a first compose over budget keeps the picked group, discount and length selected", async () => {
    groups2();
    await start();
    h.turn.mutateAsync = vi.fn(async () => over);
    await click(btn("Wedding hampers")!);
    await click(btn("20%")!);
    await click(btn("7 days")!);
    await click(btn("Show me the offer")!);
    expect(onChips().map((t) => t!.replace(/\d+$/, ""))).toEqual(["Wedding hampers", "20%", "7 days"]);
    // Raise is the one dark button: words typed now bring the send button back, outlined
    await setValue(box(), "tea");
    expect(btn("Show me the offer")!.dataset.variant).toBe("outline");
  });

  it("6: a refused sentence shows no guess", async () => {
    groups2();
    await open(over);
    expect(onChips()).toEqual([]);
  });

  it("7: progress and the result are announced politely", async () => {
    await open(answer());
    expect(announce()).toBe("The offer preview is ready.");
    h.refine.isPending = true;
    await act(() => root.render(<OfferComposer />));
    expect(announce()).toBe("Updating the offer…");
  });

  it("over budget found at approve is said once", async () => {
    await open(answer());
    approveFails(new ApiError("OVER_BUDGET", "One order is more than is free.", 409, undefined, { budget: over.budget }));
    await confirmApprove();
    expect(container.querySelectorAll("[role=alert]")).toHaveLength(1);
  });

  it("'What this offer covers' is said once; Take out names its product", async () => {
    await open(answer(preview({ terms: { currency: "INR", capMinor: null, customers: { sentence: "All customers." } } })));
    expect(text().split("What this offer covers")).toHaveLength(2);
    expect(btn("Take out")!.getAttribute("aria-label")).toBe("Take out Small spice hamper");
  });

  it("an invalid own discount on an open offer says why", async () => {
    await open(answer());
    await setValue(container.querySelector("#offer-own-depth") as HTMLInputElement, "150");
    expect(text()).toContain("Enter a whole number from 1 to 99.");
  });

  it("dates: from today on, and an end before the start is said and not sent", async () => {
    await open(answer());
    const [from, to] = await openDates();
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
    expect(from!.min).toBe(today);
    await setValue(from!, "2999-01-10");
    await setValue(to!, "2999-01-05");
    await click(btn("Use these dates")!);
    expect(text()).toContain("The end date is before the start date.");
    await setValue(from!, "2001-01-01");
    await click(btn("Use these dates")!);
    expect(text()).toContain("Pick a date from today on.");
    expect(h.refine.mutate).not.toHaveBeenCalled();
  });

  it("a name too large to pick is not cut; the tick is inside its warning box; own amount opens a new tab", async () => {
    groups2();
    await open(answer(preview({ marginWarning: warn([low]) })));
    const name = [...container.querySelectorAll("span")].find((s) => s.textContent === "Everything in the festive season catalogue")!;
    expect(name.className).not.toContain("truncate");
    expect(tick()!.closest("[data-kind]")!.getAttribute("data-kind")).toBe("low");
    refineAnswers(over);
    await click(btn("20%")!);
    const link = [...container.querySelectorAll("a")].find((a) => a.textContent === "Set my own amount")!;
    expect(link.getAttribute("target")).toBe("_blank");
  });
});
