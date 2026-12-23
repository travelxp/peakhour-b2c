import { describe, expect, it } from "vitest";
import { rowPriceLine } from "./x-posting";

describe("the X row price chip", () => {
  it("names the price of a plain post from the api's number, and is quiet when no price is set", () => {
    expect(rowPriceLine({ plain: 20, link: 240 })).toBe("X posts · 20 Peaks each");
    expect(rowPriceLine({ plain: 1, link: null })).toBe("X posts · 1 Peak each");
    expect(rowPriceLine({ plain: null, link: 240 })).toBeNull();
  });
});
