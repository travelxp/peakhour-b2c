// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

const h = vi.hoisted(() => ({
  access: { known: true, canDecide: true, canAct: true },
  blockers: {} as Record<string, unknown>,
  turn: { mutate: vi.fn(), isPending: false },
  refine: { mutate: vi.fn(), isPending: false },
  approve: { mutate: vi.fn(), isPending: false },
  abandon: { mutate: vi.fn() },
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/hooks/use-can-decide-prices", () => ({ useCommerceAccess: () => h.access }));
vi.mock("@/hooks/use-commerce-money", () => ({ useCommerceMoney: () => (m: number, c: string) => `${c} ${(m / 100).toFixed(2)}` }));
vi.mock("@/hooks/use-commerce-offers", () => ({ useComposeBlockers: () => h.blockers, useComposeTurn: () => h.turn, useComposeRefine: () => h.refine, useComposeApprove: () => h.approve, useComposeAbandon: () => h.abandon }));
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));

const { OfferComposer } = await import("./offers-composer");

const preview = {
  type: "offer_preview",
  sessionId: "s1",
  title: "20% off winter coats",
  subtitle: "This weekend",
  depthPercent: 20,
  window: { startsAt: null, endsAt: null, durationHours: 72, read: "Fri to Sun" },
  products: [{ id: "p1", title: "Wool Coat", priceMinor: 10000, currency: "INR", marginAfterPct: 31.5, perUnitGivenAwayMinor: 2000, finalPriceMinor: 8000 }],
  dropped: [],
  limits: { deepestDiscountPct: 40, lowestMarginPct: 25 },
  price: { peaks: 15, free: false, token: "tok", expiresAt: 1 },
  shopifyConflicts: { state: "checked", items: [{ id: "d1", title: "Winter sale", method: "automatic", endsAt: null, scope: "these_products", combines: false }], ids: ["d1"] },
};
const refine = { depth: { current: 20, cap: 40, options: [10, 20, 30] }, window: { options: [{ hours: 72, label: "3 days" }] }, products: [{ id: "p1", title: "Wool Coat", included: true }], editsLeft: 5 };

let container: HTMLDivElement;
let root: Root;
const show = () => act(() => root.render(<OfferComposer />));
const btn = (label: string) => [...container.querySelectorAll("button")].find((b) => b.textContent?.includes(label)) as HTMLButtonElement | undefined;

beforeEach(() => {
  h.access = { known: true, canDecide: true, canAct: true };
  h.blockers = { data: { canDescribe: true, blockers: [] }, isPending: false };
  h.turn = { mutate: vi.fn(), isPending: false };
  h.approve = { mutate: vi.fn(), isPending: false };
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("OfferComposer", () => {
  it("says why describing is off when the api names a blocker, and shows no box", async () => {
    h.blockers = { data: { canDescribe: false, blockers: [{ code: "engine_off", sentence: "The Offers Engine is off." }] }, isPending: false };
    await show();
    expect(container.textContent).toContain("The Offers Engine is off.");
    expect(container.querySelector("textarea")).toBeNull();
  });

  it("sends the sentence, and shows margin per product, the clash list and the Peaks price before anything runs", async () => {
    h.turn.mutate = vi.fn((_i, o) => o.onSuccess({ kind: "preview", sessionId: "s1", preview, refine }));
    await show();
    const box = container.querySelector("textarea") as HTMLTextAreaElement;
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    await act(() => { set.call(box, "20% off winter coats"); box.dispatchEvent(new Event("input", { bubbles: true })); });
    await act(() => btn("Show me the offer")!.click());
    expect(h.turn.mutate).toHaveBeenCalledWith({ text: "20% off winter coats" }, expect.anything());
    const t = container.textContent ?? "";
    expect(t).toContain("Wool Coat");
    expect(t).toContain("31.5%");
    expect(t).toContain("your minimum 25%");
    expect(t).toContain("Winter sale");
    expect(t).toContain("15 Peaks");
  });

  it("approving sends the signed quote and every clash id shown; a member who cannot decide has it off", async () => {
    h.turn.mutate = vi.fn((_i, o) => o.onSuccess({ kind: "preview", sessionId: "s1", preview, refine }));
    await show();
    const box = container.querySelector("textarea") as HTMLTextAreaElement;
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    await act(() => { set.call(box, "x"); box.dispatchEvent(new Event("input", { bubbles: true })); });
    await act(() => btn("Show me the offer")!.click());
    expect(btn("Approve offer")!.disabled).toBe(false);
    await act(() => btn("Approve offer")!.click());
    const confirm = [...document.querySelectorAll("button")].filter((b) => b.textContent?.includes("Approve offer")).pop() as HTMLButtonElement;
    await act(() => confirm.click());
    expect(h.approve.mutate).toHaveBeenCalledWith({ sessionId: "s1", quoteToken: "tok", seenConflictIds: ["d1"] }, expect.anything());
  });

  it("an editor cannot approve", async () => {
    h.access = { known: true, canDecide: false, canAct: true };
    h.turn.mutate = vi.fn((_i, o) => o.onSuccess({ kind: "preview", sessionId: "s1", preview, refine }));
    await show();
    const box = container.querySelector("textarea") as HTMLTextAreaElement;
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    await act(() => { set.call(box, "x"); box.dispatchEvent(new Event("input", { bubbles: true })); });
    await act(() => btn("Show me the offer")!.click());
    expect(btn("Approve offer")!.disabled).toBe(true);
  });
});
