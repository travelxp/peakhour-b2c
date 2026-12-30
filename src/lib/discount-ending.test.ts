import { describe, expect, it, vi } from "vitest";
import { endingNotice, endingSentence, firstPeriods } from "./discount-ending";

const zone = vi.hoisted(() => ({ value: "Europe/London" as string | null }));
vi.mock("@/lib/team-time-zone", () => ({ knownTeamTimeZone: () => zone.value }));

const quote = { discountDurationTerms: 3, discountFullPriceAt: "2027-03-30T00:00:00.000Z", listAmount: 19 };

describe("a discount that ends, in words", () => {
  it("says how long, then the price and the api's date", () => {
    const s = endingSentence(quote, "GBP", "monthly")!;
    expect(s).toMatch(/^For your first 3 months\. Then .*19\.00 a month from .*2027\.$/);
    expect(s).toContain("March");
  });

  it("says nothing for a discount for life, without the api's date, or with no discount", () => {
    expect(endingSentence({ ...quote, discountDurationTerms: null }, "GBP", "monthly")).toBeNull();
    expect(endingSentence({ discountDurationTerms: 3, listAmount: 19 }, "GBP", "monthly")).toBeNull();
    expect(endingSentence(undefined, "GBP", "monthly")).toBeNull();
  });

  it("dates it in the business's zone, and says nothing while no zone is known", () => {
    zone.value = "America/New_York";
    expect(endingSentence(quote, "GBP", "month")).toContain("29");
    zone.value = null;
    expect(endingSentence(quote, "GBP", "month")).toBeNull();
    zone.value = "Europe/London";
  });

  it("counts months, quarters as months, and years", () => {
    expect([firstPeriods(1, "monthly"), firstPeriods(12, "month"), firstPeriods(2, "quarterly"), firstPeriods(1, "year"), firstPeriods(2, "yearly")]).toEqual(["month", "12 months", "6 months", "year", "2 years"]);
  });

  it("the plan page's two lines", () => {
    const n = endingNotice({ on: "2027-03-30T00:00:00.000Z", amount: 19, currency: "GBP", interval: "month" })!;
    expect(n.title).toMatch(/^Your discount ends on .*March.*2027$/);
    expect(n.text).toMatch(/^From then you pay .*19\.00 a month$/);
  });
});
