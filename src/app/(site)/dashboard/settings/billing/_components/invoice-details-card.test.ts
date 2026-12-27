import { describe, it, expect } from "vitest";
import { checkInvoiceDetails } from "./invoice-details-card";
import type { GeneralCountryRule } from "@/lib/general-rules";

const IN: GeneralCountryRule = {
  code: "IN", name: "India", postalLabel: "PIN code", postalExample: "682036", postalPattern: "^[1-9][0-9]{5}$", regionLabel: "State", regions: [],
  taxId: { kind: "gstin", field: "gstin", label: "GSTIN", example: "32AAKCT4417M1Z6", pattern: "^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$", hint: "" },
};
const US: GeneralCountryRule = { code: "US", name: "United States", postalLabel: "ZIP code", postalExample: "94103", postalPattern: "^[0-9]{5}$", regionLabel: "State", regions: [], taxId: null };
const v = (taxNumber: string) => ({ legalName: "Table Story", taxNumber, billingEmail: "a@b.in" });

describe("checkInvoiceDetails", () => {
  it("a changed number is checked by the country's rule", () => {
    expect(checkInvoiceDetails(v("nope"), "IN", [IN, US], v("")).taxNumber).toMatch(/GSTIN/);
    expect(checkInvoiceDetails(v("32AAKCT4417M1Z6"), "IN", [IN, US], v("")).taxNumber).toBeUndefined();
  });
  it("an untouched saved number never blocks a save (it may sit in a disabled field)", () => {
    expect(checkInvoiceDetails(v("legacy-number"), "IN", [IN, US], v("legacy-number")).taxNumber).toBeUndefined();
    expect(checkInvoiceDetails(v("legacy-number"), "US", [IN, US], v("legacy-number")).taxNumber).toBeUndefined();
  });
  it("with no rule loaded the api checks it; with none for the country a changed number is refused, and clearing is always fine", () => {
    expect(checkInvoiceDetails(v("nope"), "IN", undefined, v("")).taxNumber).toBeUndefined();
    expect(checkInvoiceDetails(v("123"), "US", [IN, US], v("")).taxNumber).toMatch(/no tax number/);
    expect(checkInvoiceDetails(v(""), "US", [IN, US], v("legacy")).taxNumber).toBeUndefined();
  });
});
