import { describe, expect, it } from "vitest";
import type { PlanCoverAnswer, ProfitGuardAnswer } from "@/lib/api/campaign-plan";
import { recentBuyersNote, stockTrouble, runsPastShipBy, audienceLine, coverLine, landingStock, limitNotes, limitWords, listWords, productNames, reachWords, shipByLine } from "./plan-facts";

const money = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const p = (title: string, over: Partial<PlanCoverAnswer["products"][number]> = {}) => ({ id: title, title, daysOfCover: 10, inStock: true, stockKnown: true, unitsSold: 30, atRisk: false, ...over });
const cover = (products: PlanCoverAnswer["products"], missing: string[] = []): PlanCoverAnswer => ({ thresholdDays: 5, guardOn: true, products, missing });

describe("listWords", () => {
  it("joins names the way a person says them", () => {
    expect(listWords([])).toBe("");
    expect(listWords(["A"])).toBe("A");
    expect(listWords(["A", "B"])).toBe("A and B");
    expect(listWords(["A", "B", "C"])).toBe("A, B and C");
    expect(listWords(["A", "B", "C", "D", "E"])).toBe("A, B, C and 2 more");
  });
});

describe("coverLine", () => {
  it("says the days of stock each product has, as the prototype does", () => {
    expect(coverLine(cover([p("Festive hamper", { daysOfCover: 41.2 }), p("Corporate box", { daysOfCover: 26 })]))).toBe("Today: 26 days of Corporate box, 41 of Festive hamper.");
  });
  it("★no products is no line (nothing to say), not 'zero days'", () => {
    expect(coverLine(cover([]))).toBeNull();
    expect(coverLine(undefined)).toBeNull();
  });
  it("★a product with no sales, one whose stock is not counted and one that is out of stock are each said apart, never given a figure", () => {
    const line = coverLine(cover([p("Slow", { daysOfCover: null }), p("Uncounted", { stockKnown: false, daysOfCover: null }), p("Gone", { inStock: false, daysOfCover: 0 }), p("Fine", { daysOfCover: 12 })]));
    expect(line).toBe("Today: 12 days of Fine. Slow: no recent sales to measure it by. Uncounted: stock is not counted. Gone: out of stock.");
  });
  it("★a product the catalog no longer holds is named as gone, not dropped", () => {
    expect(coverLine(cover([p("A", { daysOfCover: 5 })], ["x"]))).toBe("Today: 5 days of A. 1 chosen product is no longer in your catalog.");
  });
  it("★the products that run out first are the ones named, and 'under a day' stays whole after the first", () => {
    const line = coverLine(cover([p("Plenty", { daysOfCover: 90 }), p("Mid", { daysOfCover: 20 }), p("Low", { daysOfCover: 0.4 }), p("Lowish", { daysOfCover: 3 }), p("Lots", { daysOfCover: 70 })]));
    expect(line).toBe("Today: under a day of Low, 3 of Lowish, 20 of Mid and 2 more.");
    expect(coverLine(cover([p("A", { daysOfCover: 5 }), p("B", { daysOfCover: 0.3 })]))).toBe("Today: under a day of B, 5 of A.");
    expect(coverLine(cover([p("A", { daysOfCover: 0.2 }), p("B", { daysOfCover: 0.3 })]))).toBe("Today: under a day of A, under a day of B.");
  });
  it("under a day is said as under a day", () => {
    expect(coverLine(cover([p("A", { daysOfCover: 0.4 })]))).toBe("Today: under a day of A.");
  });
});

describe("landingStock", () => {
  it("in stock only when every product is counted and in stock", () => {
    expect(landingStock(cover([p("A"), p("B")]))).toEqual({ state: "ok", text: "In stock" });
  });
  it("★names the product that is out of stock", () => {
    expect(landingStock(cover([p("A"), p("Gone", { inStock: false })]))).toEqual({ state: "out", text: "Gone is out of stock" });
  });
  it("★an uncounted product, or a missing one, is never called in stock", () => {
    expect(landingStock(cover([p("A"), p("B", { stockKnown: false })]))?.state).toBe("unknown");
    expect(landingStock(cover([p("A")], ["gone"]))?.state).toBe("unknown");
  });
  it("\u2605round 6 (2): a product gone from the catalog is said whatever else remains: never 'In stock', never only the out-of-stock one", () => {
    expect(landingStock(cover([p("A")], ["gone"]))).toEqual({ state: "unknown", text: "1 chosen product is no longer in your catalog" });
    expect(landingStock(cover([p("A"), p("Out", { inStock: false })], ["g1", "g2"]))).toEqual({ state: "unknown", text: "2 chosen products are no longer in your catalog" });
  });
  it("no products, no line", () => {
    expect(landingStock(cover([]))).toBeNull();
    // ★every chosen product gone from the catalog: an unknown state with a sentence, not nothing
    expect(landingStock(cover([], ["gone"]))).toEqual({ state: "unknown", text: "1 chosen product is no longer in your catalog" });
  });
});

describe("limitWords", () => {
  const guard = (over: Partial<ProfitGuardAnswer> = {}): ProfitGuardAnswer => ({ limitPerOrder: 612, aimPerOrder: 459, currency: "INR", basis: { windowDays: 30, orders: 20, revenue: 43600, margin: 12240, uncostedShare: 0, averageOrder: 2180, costPerOrder: 1568 }, ...over });
  it("gives the aim and the most, with the average order they came from", () => {
    expect(limitWords(guard(), money)).toEqual({
      aim: "Aim for ₹459 an order.",
      most: "The most you can pay is ₹612: that is what you keep on an average order of ₹2,180 after what the products cost. Above that, an order loses money.",
    });
  });
  it("★no limit, no words: the page says why instead", () => {
    expect(limitWords(guard({ limitPerOrder: null, aimPerOrder: null }), money)).toBeNull();
    expect(limitWords(undefined, money)).toBeNull();
  });
  it("★an api that sent no aim is not given one here; no average order drops that clause, not the sentence", () => {
    const w = limitWords(guard({ aimPerOrder: undefined, basis: { windowDays: 30, orders: 20, revenue: 1, margin: 1, uncostedShare: 0 } }), money)!;
    expect(w.aim).toBeNull();
    expect(w.most).toBe("The most you can pay is ₹612: that is what you keep after what the products cost. Above that, an order loses money.");
  });
});

describe("productNames", () => {
  it("lists the titles that have words", () => {
    expect(productNames(cover([p("A"), p(" ")]))).toEqual(["A"]);
    expect(productNames(undefined)).toEqual([]);
  });
});


describe("CAMPNEW facts: fee notes, ship-by and audience size", () => {
  it("names a payment fee that was read and says what was not", () => {
    expect(limitNotes({ limitPerOrder: 1, currency: "INR", basis: { windowDays: 30, orders: 1, revenue: 1, margin: 1, uncostedShare: 0, paymentFeePct: 2 } } as never)).toContain("The 2% payment fee is taken off.");
    // ★round 10: no basis, no claim about the fee
    expect(limitNotes(undefined)).not.toContain("ayment fee");
    expect(limitNotes({ limitPerOrder: null, currency: "INR" } as never)).not.toContain("ayment fee");
    expect(limitNotes({ limitPerOrder: 1, currency: "INR", basis: { windowDays: 30, orders: 1, revenue: 1, margin: 1, uncostedShare: 0 } } as never)).toContain("Payment fees are not taken off");
    expect(limitNotes(undefined)).toContain("Delivery cost is not recorded");
  });
  it("words the ship-by day and never invents one", () => {
    const o = { key: "christmas", name: "Christmas", date: "2026-12-25" };
    expect(shipByLine({ occasion: o, shipBy: "2026-12-19", dispatchDays: 1, deliveryDays: 5, runsPastShipBy: false }, "2026-12-18")).toBe("Christmas is on 25 December. Orders placed after 19 December may not arrive in time (dispatch 1 day, delivery up to 5 days).");
    expect(shipByLine({ occasion: o, shipBy: null, dispatchDays: null, deliveryDays: null, runsPastShipBy: false }, "2026-12-18")).toContain("Add your delivery days in Policies");
    // ★a value the api did not have is left out, not shown as 0
    expect(shipByLine({ occasion: o, shipBy: "2026-12-19", dispatchDays: null, deliveryDays: 5, runsPastShipBy: false }, "2026-12-18")).toContain("(delivery up to 5 days)");
    expect(shipByLine({ occasion: o, shipBy: "2026-12-19", dispatchDays: null, deliveryDays: 5, runsPastShipBy: false }, "2026-12-18")).not.toContain("dispatch");
    expect(shipByLine(null, "2026-12-18")).toBeNull();
  });
  it("sizes an audience, or says it is known after start (never a zero)", () => {
    expect(reachWords({ kind: "count", value: 12000 })).toBe("about 12,000 people");
    expect(reachWords({ kind: "unsupported" })).toBe("size known after start");
    expect(reachWords({ kind: "below_floor" })).toBe("too small for the channel to count");
    expect(audienceLine({ id: "a", name: "A", reads: [] })).toBe("A: size known after start.");
    // ★round 9 (A8): Meta is named by the apps that are ON
    const meta = { id: "a", name: "Past buyers", reads: [{ channel: "meta", reach: { kind: "count", value: 5400 } }] } as never;
    expect(audienceLine(meta, ["instagram", "google_search"])).toMatch(/^Past buyers: Instagram about 5,400/);
    expect(audienceLine(meta, ["instagram", "google_search"])).not.toContain("Facebook");
    expect(audienceLine(meta, ["instagram", "facebook"])).toContain("Instagram and Facebook");
  });
});

describe("recentBuyersNote", () => {
  it("says what Start does, and names each channel that cannot take a customer list, up front", () => {
    expect(recentBuyersNote(true, [])).toBe("At Start, people who bought in the last 30 days and agreed to marketing are left out. Their addresses are scrambled before they leave Peakhour.");
    expect(recentBuyersNote(true, ["Google", "LinkedIn"])).toContain("Google and LinkedIn cannot take a customer list yet, so nobody is left out there.");
  });
  it("★off says they will see the ads, and names no channel", () => {
    expect(recentBuyersNote(false, ["Google"])).toBe("People who bought recently will see these ads too.");
  });
});

describe("stockTrouble and runsPastShipBy", () => {
  it("★trouble is the api's verdict (atRisk), not a rule kept on the page: the page does not re-derive it from days, and a product gone from the catalog is trouble too", () => {
    expect(stockTrouble(cover([p("A", { daysOfCover: 4.9, atRisk: true })]))).toBe(true);
    // the same days with the api saying no (guard off, or a plan number lower) is not trouble: the page never second-guesses it
    expect(stockTrouble(cover([p("A", { daysOfCover: 1, atRisk: false })]))).toBe(false);
    expect(stockTrouble(cover([p("A")], ["gone"]))).toBe(true);
    expect(stockTrouble(undefined)).toBe(false);
  });
  it("runs past the ship-by day only when the end day is after it", () => {
    const s = { occasion: { key: "x", name: "X", date: "2026-12-25" }, shipBy: "2026-12-19", dispatchDays: 1, deliveryDays: 5, runsPastShipBy: false };
    expect(runsPastShipBy(s, "2026-12-20")).toBe(true);
    expect(runsPastShipBy(s, "2026-12-19")).toBe(false);
    expect(runsPastShipBy({ ...s, shipBy: null }, "2027-01-01")).toBe(false);
  });
});
