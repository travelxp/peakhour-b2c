// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import type { WaitingOfferIdea } from "@/lib/api/commerce-offers";

const h = vi.hoisted(() => ({
  access: { known: true, canDecide: true, canAct: true },
  approve: { mutate: vi.fn(), isPending: false },
  dismiss: { mutate: vi.fn(), isPending: false, variables: undefined },
  check: { data: undefined as unknown, isPending: false, isError: false, isFetching: false, refetch: vi.fn() },
  checkArgs: [] as unknown[][],
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/hooks/use-can-decide-prices", () => ({ useCommerceAccess: () => h.access }));
vi.mock("@/hooks/use-commerce-offers", () => ({
  useApproveOffer: () => h.approve,
  useDismissOfferIdea: () => h.dismiss,
  useOfferIdeaCheck: (...a: unknown[]) => { h.checkArgs.push(a); return h.check; },
}));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ store: { shopDomain: "shop.example" }, path: (p: string) => p }) }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatNumber: (n: number) => String(n), formatRelativeTime: () => "yesterday", formatDateTime: () => "8 Dec", locale: "en-GB" }) }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace: vi.fn() }), usePathname: () => "/dashboard/commerce/offers" }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), info: vi.fn(), error: vi.fn() } }));

const { WaitingIdeas, NO_IDEAS_TITLE, ideaFacts } = await import("./offers-ideas");

const idea = (o: Partial<WaitingOfferIdea> = {}): WaitingOfferIdea => ({
  id: "r1", title: "15% off pepper", subtitle: null, archetype: "bundle", depthPercent: 15, durationHours: 168, reason: "Selling slowly", criticLine: null, withdrawn: null,
  productCount: 1, canCode: true, peaksCharged: 10, peaksUnits: 1, createdAt: "2026-12-08T06:10:00Z",
  plan: { currency: "INR", price: { fullMinor: 42000, offerMinor: 35700 }, margin: { leftPct: 36, floorPct: 35 }, spendLimitMinor: 600000, maxDepthPercent: 20, beforePaymentFees: false }, ...o,
});

let container: HTMLDivElement;
let root: Root;
const show = (ideas: WaitingOfferIdea[], codeWriting: "on" | "stage" = "on", canDecide = true) => act(() => root.render(<WaitingIdeas ideas={ideas} codeWriting={codeWriting} canDecide={canDecide} timezone="UTC" />));
const btn = (label: string) => [...document.body.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith(label)) as HTMLButtonElement | undefined;
const radio = (v: string) => container.querySelector(`button[role="radio"][value="${v}"]`) as HTMLButtonElement;

beforeEach(() => {
  h.access = { known: true, canDecide: true, canAct: true };
  h.approve = { mutate: vi.fn(), isPending: false };
  h.dismiss = { mutate: vi.fn(), isPending: false, variables: undefined };
  h.check = { data: undefined, isPending: true, isError: false, isFetching: false, refetch: vi.fn() };
  h.checkArgs = [];
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => { vi.useRealTimers(); act(() => root.unmount()); container.remove(); document.body.innerHTML = ""; });

describe("waiting offer ideas", () => {
  it("empty list says so", () => {
    show([]);
    expect(container.textContent).toContain(NO_IDEAS_TITLE);
  });

  it("shows what the idea cost; an unrecorded cost is never free", () => {
    show([idea({ peaksCharged: null, peaksUnits: null })]);
    expect(container.textContent).toContain("Cost not recorded");
    expect(container.textContent).not.toMatch(/\b0 Peaks\b|No Peaks charged/);
  });

  it("approve asks first, then sends Automatic", () => {
    show([idea()]);
    act(() => btn("Approve")!.click());
    expect(h.approve.mutate).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("Start this offer?");
    expect(document.body.textContent).toContain("shop.example");
    act(() => btn("Start offer")!.click());
    expect(h.approve.mutate.mock.calls[0]![0]).toEqual({ id: "r1", reach: "automatic", codeChannels: undefined });
  });

  it("With a code sends the picked places", () => {
    h.check = { ...h.check, isPending: false, data: { depthPercent: 15, money: null, spendLimitMinor: null, conflicts: { state: "checked", items: [], more: 0 }, blocked: null, wouldRefuse: null } };
    vi.useFakeTimers();
    show([idea()]);
    act(() => radio("code").click());
    expect(container.textContent).toContain("Where each code is used");
    // Approve waits for the reach to settle before it asks the api
    expect(btn("Approve")!.disabled).toBe(true);
    act(() => { vi.advanceTimersByTime(700); });
    vi.useRealTimers();
    act(() => btn("Approve")!.click());
    expect(document.body.textContent).toContain("Start this offer with 2 codes?");
    act(() => btn("Start offer")!.click());
    expect(h.approve.mutate.mock.calls[0]![0]).toEqual({ id: "r1", reach: "code", codeChannels: ["whatsapp", "email"] });
  });

  it("With a code is greyed with its reason while code writing is off", () => {
    show([idea()], "stage");
    expect(radio("code").disabled).toBe(true);
    expect(container.textContent).toContain("not switched on yet");
  });

  it("a store that cannot code says so", () => {
    show([idea({ canCode: false })]);
    expect(radio("code").disabled).toBe(true);
    expect(container.textContent).toContain("can't take discount codes");
  });

  it("a withdrawn idea cannot be approved", () => {
    show([idea({ withdrawn: "A reviewer found a loss." })]);
    expect(btn("Approve")).toBeUndefined();
    expect(container.textContent).toContain("can't be approved");
  });

  it("a viewer reads only: Approve is off with the role line", () => {
    h.access = { known: true, canDecide: false, canAct: false };
    show([idea()], "on", false);
    expect(btn("Approve")!.disabled).toBe(true);
    expect(btn("Not now")!.disabled).toBe(true);
    expect(container.textContent).toContain("Only an owner or admin");
  });

  it("Not now dismisses the idea", () => {
    show([idea()]);
    act(() => btn("Not now")!.click());
    expect(h.dismiss.mutate.mock.calls[0]![0]).toEqual({ id: "r1" });
  });

  it("facts leave out what is not known", () => {
    expect(ideaFacts({ depthPercent: null, durationHours: null, productCount: 0 })).toBe("Discount not set");
    expect(ideaFacts({ depthPercent: 10, durationHours: 24, productCount: 2 })).toBe("10% off for 1 day on 2 products");
  });

  it("does not call an idea free to look at: the detail shows the margin and the spend limit from the idea's plan", () => {
    show([idea()]);
    expect(container.textContent).toContain("Margin after the discount 36%, above your 35% floor");
    expect(container.textContent).toContain("discounts stop at");
    expect(container.textContent).toContain("→");
  });
});

describe("the detail checks the discount against the store", () => {
  const checkOf = (over: Record<string, unknown> = {}) => ({ depthPercent: 15, money: { currency: "INR", priceMinor: 42000, offerPriceMinor: 35700, marginPct: 36.2, floorPct: 35, belowFloor: false }, spendLimitMinor: 600000, conflicts: { state: "checked", items: [], more: 0 }, blocked: null, ...over });
  const ready = (data: unknown) => { h.check = { ...h.check, data, isPending: false }; };

  it("says No clash when nothing in the store covers the product", () => {
    ready(checkOf());
    show([idea()]);
    expect(container.textContent).toContain("Other discounts");
    expect(container.textContent).toContain("No clash");
    expect(container.textContent).toContain("Approve would wait until you stop one");
  });

  it("names a discount that overlaps and says Shopify applies the better one", () => {
    ready(checkOf({ conflicts: { state: "checked", items: [{ title: "Winter sale", method: "automatic", combines: false }], more: 0 } }));
    show([idea()]);
    expect(container.textContent).toContain("Winter sale");
    expect(container.textContent).toContain("Shopify applies the better of the two");
    expect(btn("Approve")!.disabled).toBe(false);
  });

  it("a clash holds Approve back and says why", () => {
    ready(checkOf({ blocked: 'Your Shopify discount "Spring offer" combines with this offer, so shoppers would get about 35% off together. That leaves about 9% margin, under your 15% minimum. Nothing was saved.' }));
    show([idea()]);
    expect(container.textContent).toContain("Clash");
    expect(container.textContent).toContain("Spring offer");
    expect(container.textContent).toContain("Approve waits until you stop one of them");
    expect(container.textContent).not.toContain("Nothing was saved");
    expect(btn("Approve")!.disabled).toBe(true);
  });

  it("a margin under the floor at the discount holds Approve back", () => {
    ready(checkOf({ money: { currency: "INR", priceMinor: 42000, offerPriceMinor: 35700, marginPct: 12, floorPct: 15, belowFloor: true } }));
    show([idea()]);
    expect(container.textContent).toContain("under your 15% floor. Approve would refuse it");
    expect(btn("Approve")!.disabled).toBe(true);
  });

  it("a check that could not be read is not 'no clash': it says so and offers another try", () => {
    h.check = { ...h.check, data: undefined, isPending: false, isError: true };
    show([idea()]);
    expect(container.textContent).toContain("could not check your store's discounts");
    expect(container.textContent).not.toContain("No clash");
    act(() => btn("Check again")!.click());
    expect(h.check.refetch).toHaveBeenCalled();
  });

  it("Change the discount: the new percentage is checked, then approved as an edit", () => {
    ready(checkOf());
    show([idea()]);
    act(() => btn("Change the discount")!.click());
    const input = container.querySelector("input#depth-r1") as HTMLInputElement;
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    act(() => { set.call(input, "10"); input.dispatchEvent(new Event("input", { bubbles: true })); });
    act(() => btn("Check this discount")!.click());
    expect(h.checkArgs.at(-1)).toEqual(["r1", 10, true, "automatic", ["email", "whatsapp"]]);
    expect(container.textContent).toContain("You changed the discount from 15% to 10%");
    act(() => btn("Approve")!.click());
    act(() => btn("Start offer")!.click());
    expect(h.approve.mutate.mock.calls[0]![0]).toEqual({ id: "r1", reach: "automatic", codeChannels: undefined, editedDiscount: 10 });
  });

  it("only a whole number up to what the margin allows can be tried", () => {
    ready(checkOf());
    show([idea()]);
    act(() => btn("Change the discount")!.click());
    const input = container.querySelector("input#depth-r1") as HTMLInputElement;
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    for (const bad of ["0", "21", "51", "12.5", "abc", ""]) {
      act(() => { set.call(input, bad); input.dispatchEvent(new Event("input", { bubbles: true })); });
      expect(btn("Check this discount")!.disabled).toBe(true);
    }
  });

  it("going back to the idea's own discount sends no edit", () => {
    ready(checkOf());
    show([idea()]);
    act(() => btn("Change the discount")!.click());
    const input = container.querySelector("input#depth-r1") as HTMLInputElement;
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    act(() => { set.call(input, "10"); input.dispatchEvent(new Event("input", { bubbles: true })); });
    act(() => btn("Check this discount")!.click());
    act(() => btn("Go back to 15%")!.click());
    act(() => btn("Approve")!.click());
    act(() => btn("Start offer")!.click());
    expect(h.approve.mutate.mock.calls[0]![0]).not.toHaveProperty("editedDiscount");
  });

  it("a viewer cannot change the discount", () => {
    h.access = { known: true, canDecide: false, canAct: false };
    show([idea()], "on", false);
    expect(btn("Change the discount")!.disabled).toBe(true);
  });
});

describe("Approve is held until the discount has been judged", () => {
  const checkOf = (over: Record<string, unknown> = {}) => ({ depthPercent: 10, money: { currency: "INR", priceMinor: 42000, offerPriceMinor: 37800, marginPct: 40, floorPct: 35, belowFloor: false }, spendLimitMinor: 600000, conflicts: { state: "checked", items: [], more: 0 }, blocked: null, wouldRefuse: null, ...over });
  const setInput = (v: string) => {
    const input = container.querySelector("input#depth-r1") as HTMLInputElement;
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    act(() => { set.call(input, v); input.dispatchEvent(new Event("input", { bubbles: true })); });
  };
  const change = (to: string) => { act(() => btn("Change the discount")!.click()); setInput(to); act(() => btn("Check this discount")!.click()); };

  it("an idea with no discount recorded stays approvable, and sends no edit", () => {
    h.check = { ...h.check, data: checkOf(), isPending: false };
    show([idea({ depthPercent: null })]);
    expect(btn("Approve")!.disabled).toBe(false);
    act(() => btn("Approve")!.click());
    act(() => btn("Start offer")!.click());
    expect(h.approve.mutate.mock.calls[0]![0]).not.toHaveProperty("editedDiscount");
  });

  it("a changed discount whose check is still running holds Approve", () => {
    h.check = { ...h.check, data: undefined, isPending: true };
    show([idea()]);
    change("10");
    expect(btn("Approve")!.disabled).toBe(true);
  });

  it("a changed discount whose check failed holds Approve", () => {
    h.check = { ...h.check, data: undefined, isPending: false, isError: true };
    show([idea()]);
    change("10");
    expect(btn("Approve")!.disabled).toBe(true);
  });

  it("a changed discount whose store read came back not_checked holds Approve", () => {
    h.check = { ...h.check, data: checkOf({ conflicts: { state: "not_checked" } }), isPending: false };
    show([idea()]);
    change("10");
    expect(btn("Approve")!.disabled).toBe(true);
  });

  it("a changed discount that was judged and passed can be approved", () => {
    h.check = { ...h.check, data: checkOf(), isPending: false };
    show([idea()]);
    change("10");
    expect(btn("Approve")!.disabled).toBe(false);
  });

  it("an open editor with a draft that was not applied holds Approve", () => {
    h.check = { ...h.check, data: checkOf(), isPending: false };
    show([idea()]);
    act(() => btn("Change the discount")!.click());
    setInput("12");
    expect(btn("Approve")!.disabled).toBe(true);
  });

  it("what the check says Approve would refuse is shown and holds Approve", () => {
    h.check = { ...h.check, data: checkOf({ wouldRefuse: "This offer would take sales from your other products." }), isPending: false };
    show([idea()]);
    expect(container.textContent).toContain("This offer would take sales from your other products.");
    expect(btn("Approve")!.disabled).toBe(true);
  });

  it("a lapsed idea or a product kept out of discounts says so and cannot be approved", () => {
    h.check = { ...h.check, data: checkOf(), isPending: false };
    show([idea({ cannotApprove: "This idea has lapsed." })]);
    expect(container.textContent).toContain("This idea has lapsed.");
    expect(btn("Approve")!.disabled).toBe(true);
  });

  it("a fresh margin keeps the caveat when no payment fee was taken out", () => {
    h.check = { ...h.check, data: checkOf(), isPending: false };
    show([idea({ plan: { currency: "INR", price: { fullMinor: 42000, offerMinor: 35700 }, margin: { leftPct: 36, floorPct: 35 }, spendLimitMinor: 600000, maxDepthPercent: 20, beforePaymentFees: true } })]);
    expect(container.textContent).toContain("above your 35% floor, before payment fees");
  });

  it("the draft is held to what the margin allows, and says so", () => {
    h.check = { ...h.check, data: checkOf(), isPending: false };
    show([idea()]);
    act(() => btn("Change the discount")!.click());
    setInput("25");
    expect(btn("Check this discount")!.disabled).toBe(true);
    expect(container.textContent).toContain("Your margin allows up to 20%");
    setInput("20");
    expect(btn("Check this discount")!.disabled).toBe(false);
  });

  it("a plan with no allowance asks only for 1 to 50, and does not claim one", () => {
    h.check = { ...h.check, data: checkOf(), isPending: false };
    show([idea({ plan: { currency: "INR", price: null, margin: null, spendLimitMinor: null, maxDepthPercent: null, beforePaymentFees: false } })]);
    act(() => btn("Change the discount")!.click());
    setInput("50");
    expect(btn("Check this discount")!.disabled).toBe(false);
    expect(container.textContent).not.toContain("Your margin allows");
  });

  it("a withdrawn idea is never checked", () => {
    show([idea({ withdrawn: "Withdrawn after review." })]);
    expect(h.checkArgs.at(-1)![2]).toBe(false);
  });

  it("the check is asked about codes only when codes are picked", () => {
    h.check = { ...h.check, data: checkOf(), isPending: false };
    show([idea()]);
    // the reach is always said, "automatic" included
    expect(h.checkArgs.at(-1)![3]).toBe("automatic");
    vi.useFakeTimers();
    act(() => radio("code").click());
    act(() => { vi.advanceTimersByTime(700); });
    vi.useRealTimers();
    expect(h.checkArgs.at(-1)![3]).toBe("code");
    expect(h.checkArgs.at(-1)![4]).toEqual(["email", "whatsapp"]);
  });
});

describe("a depth the approval cannot set up", () => {
  it("shows the refusal, reads the store as not checked, and holds Approve", () => {
    const data = { depthPercent: 20, money: null, spendLimitMinor: null, conflicts: null, blocked: null, conflictsKept: false, wouldRefuse: "This offer's budget pays for 1 order, too few for 2 codes. Pick fewer channels." };
    h.check = { ...h.check, data, isPending: false };
    show([idea()]);
    expect(container.textContent).toContain("too few for 2 codes");
    expect(container.textContent).toContain("were not read");
    expect(btn("Approve")!.disabled).toBe(true);
  });
});

describe("the detail, round 2", () => {
  const checkOf = (over: Record<string, unknown> = {}) => ({ depthPercent: 10, money: { currency: "INR", priceMinor: 42000, offerPriceMinor: 37800, marginPct: 40, floorPct: 35, belowFloor: false }, spendLimitMinor: 600000, conflicts: { state: "checked", items: [], more: 0 }, blocked: null, wouldRefuse: null, ...over });
  const setInput = (v: string) => {
    const input = container.querySelector("input#depth-r1") as HTMLInputElement;
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    act(() => { set.call(input, v); input.dispatchEvent(new Event("input", { bubbles: true })); });
  };

  it("a changed discount with no money and no refusal is settled: Approve opens", () => {
    h.check = { ...h.check, data: checkOf({ money: null }), isPending: false };
    show([idea()]);
    act(() => btn("Change the discount")!.click());
    setInput("10");
    act(() => btn("Check this discount")!.click());
    expect(btn("Approve")!.disabled).toBe(false);
  });

  it("a press on the reach holds Approve until it has settled, and asks the api only once it has", () => {
    h.check = { ...h.check, data: checkOf(), isPending: false };
    vi.useFakeTimers();
    try {
      show([idea()]);
      const before = h.checkArgs.length;
      act(() => radio("code").click());
      expect(btn("Approve")!.disabled).toBe(true);
      expect(h.checkArgs.slice(before).every((a) => a[3] === "automatic")).toBe(true);
      act(() => { vi.advanceTimersByTime(700); });
      expect(h.checkArgs.at(-1)![3]).toBe("code");
      expect(btn("Approve")!.disabled).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("run dates start at the idea's planned start while it is ahead, and at now when it has passed", () => {
    // ★the clock is pinned: on the real one, today's own run dates could read like the planned ones and fail the build for everyone
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-06-15T12:00:00.000Z"));
    try {
      h.check = { ...h.check, data: checkOf(), isPending: false };
      // a run is written "5 – 11 Mar": the start day, then the end day and the month
      const fromFifthMarch = /(?<!\d)5\s*–\s*\d+\s*Mar(?![a-z])/;
      show([idea({ startsAt: "2099-03-05T00:00:00.000Z" })]);
      expect(container.textContent).toMatch(fromFifthMarch);
      act(() => root.unmount());
      root = createRoot(container);
      show([idea({ startsAt: "2001-03-05T00:00:00.000Z" })]);
      expect(container.textContent).not.toMatch(/2001/);
      expect(container.textContent).not.toMatch(fromFifthMarch);
      expect(container.textContent).toMatch(/15\s*–\s*\d+\s*Jun/);
    } finally {
      vi.useRealTimers();
    }
  });

  it("a refusal offers Check again, which asks the api again; a lapse does not", () => {
    h.check = { ...h.check, data: checkOf({ wouldRefuse: "We could not check this offer just now. Try again in a moment." }), isPending: false };
    show([idea()]);
    act(() => btn("Check again")!.click());
    expect(h.check.refetch).toHaveBeenCalled();
    act(() => root.unmount());
    root = createRoot(container);
    h.check = { ...h.check, data: checkOf(), isPending: false };
    show([idea({ cannotApprove: "This idea has lapsed." })]);
    expect(btn("Check again")).toBeUndefined();
  });

  it("a failed check and a running one say different things on Approve, and the api's 'Nothing was saved.' is not repeated", () => {
    h.check = { ...h.check, data: undefined, isPending: false, isError: true };
    vi.useFakeTimers();
    try {
      show([idea()]);
      act(() => radio("code").click());
      act(() => { vi.advanceTimersByTime(700); });
    } finally {
      vi.useRealTimers();
    }
    expect(btn("Approve")!.title).toContain("did not finish");
    act(() => root.unmount());
    root = createRoot(container);
    h.check = { ...h.check, data: checkOf({ wouldRefuse: "It is under your floor. Nothing was saved." }), isPending: false, isError: false };
    show([idea()]);
    expect(btn("Approve")!.title).toBe("It is under your floor.");
    expect(container.textContent).not.toContain("Nothing was saved");
  });

  it("when no discount fits the margin the editor is not offered, and the sentence says so", () => {
    h.check = { ...h.check, data: checkOf(), isPending: false };
    show([idea({ plan: { currency: "INR", price: null, margin: null, spendLimitMinor: null, maxDepthPercent: null, beforePaymentFees: false, noDepthFits: true } })]);
    expect(btn("Change the discount")).toBeUndefined();
    expect(container.textContent).toContain("No lower discount fits your margin");
  });
});
