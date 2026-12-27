import { describe, expect, it } from "vitest";
import { cardLine } from "./payment-method";

describe("cardLine", () => {
  it("names the brand, last 4 and expiry", () => {
    expect(cardLine({ brand: "visa", last4: "4242", expMonth: 1, expYear: 2030 })).toBe("Visa ending 4242, expires 01/2030");
  });
  it("leaves out an expiry the rail did not give, and keeps an unknown brand as is", () => {
    expect(cardLine({ brand: "Elo", last4: "1111", expMonth: null, expYear: null })).toBe("Elo ending 1111");
  });
  it("is null when there is no card: nothing is invented", () => expect(cardLine(null)).toBeNull());
});
