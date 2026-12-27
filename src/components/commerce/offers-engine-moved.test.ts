import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (f: string) => readFileSync(`src/components/commerce/${f}`, "utf8");

describe("the Offers Engine switch lives on Offers, not Pricing (CM-OFFERS)", () => {
  it("Offers renders the card; Pricing does not, and links to Offers instead", () => {
    expect(read("offers-page.tsx")).toContain("<OffersEngineCard />");
    expect(read("pricing-page.tsx")).not.toContain("<OffersEngineCard />");
    expect(read("pricing-page.tsx")).toContain("/dashboard/commerce/offers#offers-engine");
  });
  it("no copy on Offers still says the switch is on Pricing", () => {
    expect(read("offers-page.tsx")).not.toMatch(/lives on Pricing|dashboard\/commerce\/pricing/);
  });
});
