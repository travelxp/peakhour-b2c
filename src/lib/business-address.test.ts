import { describe, expect, it } from "vitest";
import { addressLine, addressToForm, addressUpdate, EMPTY_ADDRESS_FORM } from "./business-address";

const saved = { line1: "12 High St", city: "Leeds", country: "GB", postalCode: "LS1 1AA" };

describe("addressUpdate", () => {
  it("an untouched form changes nothing", () => expect(addressUpdate(addressToForm(saved), saved)).toEqual({ ok: true, value: undefined }));
  it("an empty form removes a saved address, and does nothing when none was saved", () => {
    expect(addressUpdate(EMPTY_ADDRESS_FORM, saved)).toEqual({ ok: true, value: null });
    expect(addressUpdate(EMPTY_ADDRESS_FORM, null)).toEqual({ ok: true, value: undefined });
  });
  it("refuses a half address", () => {
    expect(addressUpdate({ ...EMPTY_ADDRESS_FORM, line1: "1 Road", country: "GB" }, null).ok).toBe(false);
  });
  it("refuses a country that is not two letters, and uppercases one that is", () => {
    expect(addressUpdate({ ...EMPTY_ADDRESS_FORM, line1: "1 Road", city: "Pune", country: "India" }, null).ok).toBe(false);
    expect(addressUpdate({ ...EMPTY_ADDRESS_FORM, line1: " 1 Road ", city: "Pune", country: "in" }, null)).toEqual({ ok: true, value: { line1: "1 Road", city: "Pune", country: "IN" } });
  });
  it("a new business starts the country from the business's own", () => expect(addressToForm(null, "in").country).toBe("IN"));
});

describe("addressLine", () => {
  it("joins the parts that exist, and is null with none", () => {
    expect(addressLine(saved)).toBe("12 High St, Leeds, LS1 1AA, GB");
    expect(addressLine(null)).toBeNull();
  });
});
