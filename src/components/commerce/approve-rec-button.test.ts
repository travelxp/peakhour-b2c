import { describe, expect, it } from "vitest";
import { PRICE_REC_TYPES } from "./approve-rec-button";

describe("ApproveRecButton", () => {
  it("asks before approving a price change, never before stock or listing work", () => {
    for (const t of ["dead_stock_recovery", "aov_increase", "margin_protect"]) expect(PRICE_REC_TYPES.has(t)).toBe(true);
    expect(PRICE_REC_TYPES.has("restock")).toBe(false);
  });
});
