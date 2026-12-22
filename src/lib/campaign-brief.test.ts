import { describe, expect, it } from "vitest";
import { briefHighlights, parseBrief, parseWhen } from "./campaign-brief";

describe("parseBrief", () => {
  it("reads product, who for, where and by when", () => {
    expect(parseBrief("Sell Christmas hampers to companies in Kochi and Bengaluru before 20 Dec")).toEqual({ product: "Christmas hampers", who: "companies", where: "Kochi and Bengaluru", when: "20 Dec" });
  });
  it("leaves what it cannot read empty", () => {
    expect(parseBrief("Sell hampers")).toEqual({ product: "hampers", who: undefined, where: undefined, when: undefined });
    expect(parseBrief("   ")).toEqual({});
  });
  it("lists only the highlights it found, in order", () => {
    expect(briefHighlights("Sell tea in Kochi").map((h) => h.key)).toEqual(["product", "where"]);
  });
});

describe("parseWhen", () => {
  const today = new Date("2026-12-05T10:00:00Z");
  it("reads a day and month as the next such day", () => {
    expect(parseWhen("20 Dec", today)).toBe("2026-12-20");
    expect(parseWhen("Dec 20", today)).toBe("2026-12-20");
    expect(parseWhen("1 Jan", today)).toBe("2027-01-01");
  });
  it("keeps a year when given and rejects non-dates", () => {
    expect(parseWhen("20 December 2027", today)).toBe("2027-12-20");
    expect(parseWhen("soon", today)).toBeUndefined();
    expect(parseWhen("31 Feb", today)).toBeUndefined();
  });
});
