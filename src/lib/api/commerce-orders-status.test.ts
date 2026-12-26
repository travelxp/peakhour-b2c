import { describe, expect, it } from "vitest";
import { rowStatus } from "./commerce-orders";

describe("the Status pill of an order", () => {
  it("an order whose shop does not say whether it shipped is \"Status not known\", never \"To ship\"", () => {
    expect(rowStatus({ status: "not_known", cod: null })).toEqual({ words: "Status not known", tone: "info" });
    expect(rowStatus({ status: "to_ship", cod: null })).toEqual({ words: "To ship", tone: "med" });
  });
  it("the cash-on-delivery answer still speaks first for both", () => {
    const cod = { status: { kind: "asked" } } as never;
    expect(rowStatus({ status: "not_known", cod })).toEqual(rowStatus({ status: "to_ship", cod }));
    expect(rowStatus({ status: "not_known", cod }).words).not.toBe("Status not known");
  });
});
