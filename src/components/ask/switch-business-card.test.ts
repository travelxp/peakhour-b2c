import { describe, it, expect } from "vitest";
import { switchCardsFrom } from "./switch-business-card";

describe("switchCardsFrom", () => {
  it("builds one card per business from tool outputs that name one", () => {
    const out = switchCardsFrom([
      { kind: "switch_business", businessId: "b2", businessName: "Bengaluru", text: "Draft" },
      { kind: "switch_business", businessId: "b2", businessName: "Bengaluru" },
      { kind: "switch_business", businessId: "b3", businessName: "Goa", title: "Draft for Goa" },
    ]);
    expect(out.map((c) => c.businessId)).toEqual(["b2", "b3"]);
    expect(out[0]).toMatchObject({ businessName: "Bengaluru", text: "Draft" });
    expect(out[1].title).toBe("Draft for Goa");
  });

  it("ignores outputs that are not switch cards or are malformed", () => {
    expect(switchCardsFrom([null, "x", 3, { kind: "listing_change" }, { kind: "switch_business", businessId: "b" }, undefined])).toEqual([]);
  });
});
