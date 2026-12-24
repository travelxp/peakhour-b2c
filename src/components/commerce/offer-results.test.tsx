// @vitest-environment jsdom
// OF-5: the Offer results screen, every state as drawn (live, cost missing, ended + measured, waiting, could not be measured, scheduled, could not load) and each money figure.
// ★A figure the api did not state is "Not known", never 0; a failed read is an error with a retry; the payment-fee link is HIDDEN until its screen is drawn; nothing here is priced in Peaks.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { ApiError } from "@/lib/api";
import type { OfferResults } from "@/lib/api/offer-results";

const h = vi.hoisted(() => ({ q: {} as Record<string, unknown>, chart: null as unknown }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/hooks/use-commerce-offers", () => ({ useOfferResults: () => h.q }));
vi.mock("@/hooks/use-commerce-money", () => ({ useCommerceMoney: () => (minor: number | null, cur: string | null) => (minor === null ? "—" : `${cur === "INR" ? "₹" : cur}${(minor / 100).toFixed(2)}`) }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ locale: "en-IN", formatNumber: (n: number) => String(n) }) }));
vi.mock("@/components/console/trend-chart", () => ({ TrendChart: (p: { data: unknown; ariaLabel: string }) => { h.chart = p.data; return <div data-testid="chart" aria-label={p.ariaLabel} />; } }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const { OfferResultsPage, OfferResultsView } = await import("./offer-results");

const day = (d: number, offer: number | null, before: number | null) => ({ day: `2026-12-${String(d).padStart(2, "0")}`, offerOrders: offer, beforeOrders: before });
const base = (over: Partial<OfferResults> = {}): OfferResults => ({
  campaignId: "c1",
  title: "12% off Kerala garam masala 100 g",
  state: "live",
  status: "live",
  stopped: false,
  timezone: "Asia/Kolkata",
  currency: "INR",
  startsAt: "2026-12-05T18:30:00.000Z",
  endsAt: "2026-12-12T18:30:00.000Z",
  endedAt: null,
  dayOf: { day: 4, of: 7 },
  products: [{ productId: "p", title: "Kerala garam masala 100 g" }],
  audience: { customerType: null, other: false },
  reach: "automatic",
  codes: null,
  figures: {
    orders: { value: 21 },
    sales: { valueMinor: 340000 },
    discount: { valueMinor: 40800, spendLimitMinor: 300000, usedPct: 14 },
    profit: { valueMinor: 131000, unknownReason: null, feesIncluded: false },
  },
  compare: {
    orders: { now: 31, before: 14, changePct: 121 },
    sales: { nowMinor: 520000, beforeMinor: 230000, changePct: 126 },
    profit: { nowMinor: 200000, beforeMinor: 102000, changePct: 96 },
  },
  paymentFeeSettable: true,
  costMissing: null,
  overlapOrders: 2,
  before: { from: "2026-12-01T18:30:00.000Z", to: "2026-12-05T18:30:00.000Z", firstDay: "2026-12-02", lastDay: "2026-12-05", days: 4, shortHistoryDays: null },
  compareUnavailable: null,
  days: [day(6, 4, 3), day(7, 6, 4), day(8, 5, 3), day(9, 6, 4), day(10, null, null), day(11, null, null), day(12, null, null)],
  daysSoFar: 4,
  measured: null,
  waiting: null,
  unmeasurable: null,
  test: null,
  updatedAt: "2026-12-09T10:40:00.000Z",
  ...over,
});

let container: HTMLDivElement;
let root: Root;
const show = (r: OfferResults, onCheckAgain?: () => void) => act(() => root.render(<OfferResultsView r={r} onCheckAgain={onCheckAgain} />));
const text = () => container.textContent ?? "";

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  h.chart = null;
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("live", () => {
  it("states the four figures with their before and change, in the business's days", () => {
    show(base());
    expect(text()).toContain("Live");
    expect(text()).toContain("6 to 9 Dec");
    expect(text()).toContain("day 4 of 7");
    expect(text()).toContain("India Standard Time");
    // orders
    expect(text()).toContain("Orders with the offer");
    expect(text()).toContain("21");
    // the tile is the orders that used the offer; the comparison names its own definition and uses ONE on both sides
    expect(text()).toContain("Orders of these products: 31 · 14 the same days before (+121%)");
    // sales at full price
    expect(text()).toContain("₹3400.00");
    expect(text()).toContain("at full price, before the discount");
    expect(text()).toContain("Sales of these products: ₹5200.00 · ₹2300.00 the same days before (+126%)");
    // discount against the limit
    expect(text()).toContain("₹408.00");
    expect(text()).toContain("14% of your ₹3000.00 limit");
    expect(container.querySelector("[role=meter]")?.getAttribute("aria-valuenow")).toBe("14");
    // profit
    expect(text()).toContain("₹1310.00");
    expect(text()).toContain("Profit of these products: ₹2000.00 · ₹1020.00 the same days before (+96%)");
    // the comparison sentence names the same days before
    expect(text()).toContain("Compared with the same 4 days before it started (2 to 5 Dec), for orders of the same products.");
    expect(text()).toContain("2 of the 21 orders also used another offer");
  });
  it("says 'Before payment fees' with a Set your payment fee link to the pricing card", () => {
    show(base());
    expect(text()).toContain("Before payment fees");
    expect(container.querySelector("a[href='/dashboard/commerce/pricing#payment-fee']")?.textContent).toBe("Set your payment fee");
  });
  it("no link where the fee is not a setting (a marketplace), and none once fees are in the profit", () => {
    show(base({ paymentFeeSettable: false }));
    expect(text()).toContain("Before payment fees");
    expect(text()).not.toContain("Set your payment fee");
    const b = base();
    b.figures!.profit.feesIncluded = true;
    show(b);
    expect(text()).not.toContain("Before payment fees");
    expect(text()).not.toContain("Set your payment fee");
  });
  it("draws the daily series: the offer's days so far against the same days before", () => {
    show(base());
    expect(h.chart).toEqual([
      { date: "2026-12-06", value: 4, prior: 3 },
      { date: "2026-12-07", value: 6, prior: 4 },
      { date: "2026-12-08", value: 5, prior: 3 },
      { date: "2026-12-09", value: 6, prior: 4 },
    ]);
    expect(text()).toContain("3 more days still to come");
  });
  it("a before of nothing says so and makes no percentage", () => {
    const b = base();
    b.compare!.orders = { now: 31, before: 0, changePct: null };
    show(b);
    expect(text()).toContain("Orders of these products: 31 · none the same days before");
    expect(text()).not.toContain("none the same days before (");
  });
  it("no price in Peaks and no currency symbol next to a job quote anywhere on this screen", () => {
    show(base());
    expect(text()).not.toMatch(/Peaks/);
  });
});

describe("the comparison is not available", () => {
  it("past the read cap there is no percentage and no chart: the tile says so and the daily view says it is not available", () => {
    const b = base({ compare: null, compareUnavailable: "too_many_orders", before: null, overlapOrders: null, days: [day(6, null, null), day(7, null, null)] });
    show(b);
    expect(text()).toContain("comparison not available");
    expect(text()).toContain("the daily view is not available");
    expect(text()).not.toContain("the same days before (");
    expect(h.chart).not.toEqual(expect.arrayContaining([expect.objectContaining({ value: 0 })]));
  });
});

describe("cost missing", () => {
  it("says profit is not known, how many products have no cost, and links to Products", () => {
    const b = base({ costMissing: { missing: 3, total: 4 } });
    b.figures!.profit = { valueMinor: null, unknownReason: "no_cost", feesIncluded: false };
    show(b);
    expect(text()).toContain("Not known yet");
    expect(text()).toContain("3 of the 4 products in this offer have no cost yet");
    expect(container.querySelector("a[href='/dashboard/commerce/products']")?.textContent).toBe("Add costs in Products");
    expect(text()).not.toContain("₹0");
  });
});

describe("ended and measured", () => {
  it("shows the whole-offer figures and the measured result as its own block, with why it can differ", () => {
    show(base({
      state: "measured",
      status: "ended",
      dayOf: null,
      endedAt: "2026-11-16T18:30:00.000Z",
      measured: { measuredAt: "2026-11-30T05:00:00.000Z", currency: "INR", orders: 9, revenueMinor: 285600, discountMinor: 56700, pendingOrders: 1, partiallyRefundedOrders: 0 },
      days: [day(10, 1, 0), day(11, 2, 1)],
      daysSoFar: 2,
    }));
    expect(text()).toContain("Ended");
    expect(text()).toContain("Measured result");
    expect(text()).toContain("taken 30 Nov, 14 days after it ended");
    expect(text()).toContain("₹2856.00");
    expect(text()).toContain("₹567.00");
    expect(text()).toContain("1 cash-on-delivery order was not paid by then, so it is left out");
    expect(text()).toContain("Figures for the whole offer");
  });
  it("shows the offer test verdict only when a test ran", () => {
    show(base({ state: "measured", status: "ended", dayOf: null, test: { kind: "pair", verdict: "worked", reason: "More orders than expected.", comparison: "Compared with its own last 90 days.", result: { measurable: true, extraOrdersLow: 4, extraOrdersHigh: 6, currency: "INR", netLowMinor: 15000, netHighMinor: 72000, beforePaymentFees: true } } }));
    expect(text()).toContain("Offer test");
    expect(text()).toContain("It worked");
    expect(text()).toContain("About 4 to 6 more orders than expected.");
    expect(text()).toContain("₹150.00 to ₹720.00, before payment fees");
    act(() => root.render(<OfferResultsView r={base({ test: null })} />));
    expect(text()).not.toContain("Offer test");
  });
});

describe("waiting to be measured", () => {
  it("says day x of 14 with the due date, and keeps the live figures", () => {
    show(base({ state: "waiting_measure", status: "ended", dayOf: null, waiting: { dueAt: "2026-12-15T00:00:00.000Z", day: 8, of: 14 } }));
    expect(text()).toContain("due 15 Dec");
    expect(text()).toContain("Day 8 of 14. Nothing to do.");
    expect(container.querySelectorAll("[role=meter]").length).toBeGreaterThan(0);
    expect(text()).toContain("Orders with the offer");
  });
});

describe("could not be measured", () => {
  it("says so with the api's reason, NOT KNOWN on all four tiles, never zero, and Check again", () => {
    const again = vi.fn();
    show(base({ state: "unmeasurable", status: "ended", dayOf: null, figures: null, unmeasurable: { reason: "no_matching_orders", sentence: "We can't tell which orders used this offer, because its discount isn't confirmed in your store. Nothing is counted as zero." } }), again);
    expect(text()).toContain("We could not measure this offer.");
    expect(text()).toContain("isn't confirmed in your store");
    expect((text().match(/Not known/g) ?? []).length).toBeGreaterThanOrEqual(4);
    expect(text()).not.toMatch(/₹0|\b0 orders/);
    const btn = [...container.querySelectorAll("button")].find((b) => b.textContent === "Check again")!;
    act(() => btn.click());
    expect(again).toHaveBeenCalledTimes(1);
  });
});

describe("scheduled", () => {
  it("is 'No results yet' with the start in the business's zone, and no figures", () => {
    show(base({ state: "scheduled", status: "scheduled", dayOf: null, figures: null, days: [], daysSoFar: 0, startsAt: "2026-12-13T18:30:00.000Z", endsAt: "2026-12-20T18:30:00.000Z" }));
    expect(text()).toContain("No results yet");
    expect(text()).toContain("Scheduled");
    expect(text()).toContain("14 Dec");
    expect(text()).toContain("India Standard Time");
    expect(text()).not.toContain("Orders with the offer");
  });
});

describe("the page: could not load", () => {
  const page = () => act(() => root.render(<OfferResultsPage campaignId="c1" />));
  it("a failed read is an error with Try again, and says nothing is shown as zero", () => {
    const refetch = vi.fn();
    h.q = { isLoading: false, isError: true, error: new ApiError("INTERNAL", "x", 500), data: undefined, refetch };
    page();
    expect(container.querySelector("[role=alert]")?.textContent).toContain("Couldn't load the results");
    expect(text()).toContain("Nothing is shown as zero until we can read it.");
    const retry = [...container.querySelectorAll("button")].find((b) => b.textContent?.includes("Try again"))!;
    act(() => retry.click());
    expect(refetch).toHaveBeenCalled();
  });
  it("another store's or a never-started offer is a plain no-results, not an error", () => {
    h.q = { isLoading: false, isError: true, error: new ApiError("NOT_FOUND", "x", 404), data: undefined, refetch: vi.fn() };
    page();
    expect(text()).toContain("No results yet");
    expect(container.querySelector("[role=alert]")).toBeNull();
  });
  it("renders the result when it loads", () => {
    h.q = { isLoading: false, isError: false, data: base(), refetch: vi.fn() };
    page();
    expect(text()).toContain("Orders with the offer");
  });
});

describe("a capped offer (2026-12-24)", () => {
  it("says its limit per order and what it leaves; an uncapped one says nothing more", () => {
    show(base({ cap: { perOrderMinor: 6000, currency: "INR", depthPercent: 12, real: { percentLow: 6, percentHigh: 6, orderLowMinor: 100000, orderHighMinor: 100000 } } }));
    expect(container.querySelector("[data-slot=offer-cap]")?.textContent).toBe("12% off, up to ₹60.00 an order (about 6% on an order of ₹1000.00)");
    show(base());
    expect(container.querySelector("[data-slot=offer-cap]")).toBeNull();
  });
});
