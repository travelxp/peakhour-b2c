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

  it("reads the api's switch_business result as is, ignoring its note, and shows no card for its other results", () => {
    const out = switchCardsFrom([
      { kind: "switch_business", businessId: "b2", businessName: "Table Story Bengaluru", title: "Draft for Bengaluru", text: "Hello", note: "This is another business." },
      { kind: "this_business", businessName: "Table Story Mumbai", note: "x" },
      { kind: "which_business", options: ["A", "B"], note: "x" },
      { kind: "no_such_business", businesses: ["A"], note: "x" },
      { error: "You are not a member of this organization." },
    ]);
    expect(out).toEqual([{ businessId: "b2", businessName: "Table Story Bengaluru", title: "Draft for Bengaluru", text: "Hello" }]);
  });
});
