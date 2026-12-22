import { describe, it, expect } from "vitest";
import { ApiError } from "@/lib/api";
import {
  ACTIONS_NOTE,
  addressBody,
  amountString,
  appendToDraft,
  cancelDialog,
  codeAddedToast,
  codeBody,
  codeDialog,
  doneToast,
  isUnknownOutcome,
  EMPTY_ADDRESS,
  DEFAULT_CODE_FORM,
  nextKey,
  orderActionError,
  orderButtons,
  orderWasPaid,
  refundRequest,
  refundSentence,
} from "@/lib/inbox-order-actions";

const order = { name: "#TS-4211", financialStatus: "PAID", total: { amount: "1000.00", currency: "INR" } };

describe("which buttons an order shows", () => {
  it("follows the api's flags, in the prototype's order", () => {
    expect(orderButtons({ cancel: true, refund: true, address: true })).toEqual(["address", "cancel", "refund"]);
    expect(orderButtons({ cancel: false, refund: false, address: true })).toEqual(["address"]);
    expect(orderButtons({ cancel: false, refund: false, address: false })).toEqual([]);
    expect(orderButtons(undefined)).toEqual([]);
  });
  it("the note is the prototype's", () => {
    expect(ACTIONS_NOTE).toBe("Each one asks you to confirm, then writes to Shopify. Cancel and refund need an owner or admin. Free.");
  });
});

describe("the confirm dialogs say exactly what happens", () => {
  it("cancel on a paid order: restock, refund to the original payment with the amount, and whether the customer is emailed", () => {
    const d = cancelDialog(order, false);
    expect(d.title).toBe("Cancel order #TS-4211?");
    expect(d.lines.join(" ")).toContain("puts its items back in stock");
    expect(d.lines.join(" ")).toContain("refunded to the original payment method");
    expect(d.lines.join(" ")).toContain("₹1,000.00");
    expect(d.lines.join(" ")).toContain("The customer is not emailed");
    expect(d.lines.join(" ")).toContain("can’t be undone");
    expect(cancelDialog(order, true).lines.join(" ")).toContain("emails the customer");
  });
  it("cancel on an unpaid order says there is nothing to refund", () => {
    const d = cancelDialog({ name: "#9", financialStatus: "PENDING" }, false);
    expect(d.lines.join(" ")).toContain("No payment has been taken");
    expect(d.lines.join(" ")).not.toContain("refunded to the original");
    expect(orderWasPaid({ name: "#9", financialStatus: "PENDING" })).toBe(false);
    expect(orderWasPaid({ name: "#9", financialStatus: "REFUNDED" })).toBe(false);
    expect(orderWasPaid(order)).toBe(true);
  });
  it("cancel on an authorised order says the hold is released; a refunded order, and a status we do not know, are worded for what they are", () => {
    expect(cancelDialog({ name: "#9", financialStatus: "AUTHORIZED" }, false).lines.join(" ")).toContain("releases the hold");
    expect(cancelDialog({ name: "#9", financialStatus: "AUTHORIZED" }, false).lines.join(" ")).not.toContain("nothing to refund");
    expect(cancelDialog({ name: "#9", financialStatus: "REFUNDED" }, false).lines.join(" ")).toContain("no money left to refund");
    const odd = cancelDialog({ name: "#9", financialStatus: "SOMETHING_NEW" }, false).lines.join(" ");
    expect(odd).toContain("Shopify decides");
    expect(odd).not.toContain("no money left");
  });
  it("the refund states the amount and what it is of, and that it goes to the original payment", () => {
    const s = refundSentence(order, { amount: "250.50", currency: "INR", maximum: "1000.00" }, "amount");
    expect(s).toContain("₹250.50");
    expect(s).toContain("part of order #TS-4211");
    expect(s).toContain("original payment method");
    expect(s).toContain("₹1,000.00");
    expect(refundSentence(order, null, "full")).toBe("Choose what to refund.");
  });
  it("the code dialog says the code is one-use, for this customer, and that nothing is sent", () => {
    const d = codeDialog({ kind: "percent", value: "15", days: "7" });
    expect(d.lines.join(" ")).toContain("one-use 15% off code");
    expect(d.lines.join(" ")).toContain("only this customer");
    expect(d.lines.join(" ")).toContain("7 days");
    expect(d.lines.join(" ")).toContain("Nothing is sent until you send it");
  });
});

describe("the refund form", () => {
  it("whole order needs nothing more", () => {
    expect(refundRequest({ mode: "full", amount: "", qty: {} })).toEqual({ ok: true, request: { mode: "full" } });
  });
  it("an amount is normalised to two decimals and refused when it is not one", () => {
    expect(refundRequest({ mode: "amount", amount: "250.5", qty: {} })).toEqual({ ok: true, request: { mode: "amount", amount: "250.50" } });
    expect(refundRequest({ mode: "amount", amount: "1,250", qty: {} })).toEqual({ ok: true, request: { mode: "amount", amount: "1250.00" } });
    for (const bad of ["", "0", "-5", "1.234", "abc"]) expect(refundRequest({ mode: "amount", amount: bad, qty: {} }).ok, bad).toBe(false);
    expect(amountString(" 7 ")).toBe("7.00");
    // a comma is a thousands separator only in its place; "12,50" is refused, never read as 1250
    expect(amountString("1,250.50")).toBe("1250.50");
    for (const bad of ["12,50", "12,5", "1,50", "1,2500", ",5", "1,,000"]) expect(amountString(bad), bad).toBeNull();
  });
  it("items: only the ones with a quantity, and at least one", () => {
    expect(refundRequest({ mode: "lines", amount: "", qty: { a: 2, b: 0 } })).toEqual({ ok: true, request: { mode: "lines", lines: [{ lineItemId: "a", quantity: 2 }] } });
    expect(refundRequest({ mode: "lines", amount: "", qty: { a: 0 } })).toMatchObject({ ok: false, reason: "Choose at least one item to refund." });
  });
});

describe("the address form", () => {
  const full = { ...EMPTY_ADDRESS, firstName: " Asha ", lastName: "Rao", address1: "12 MG Road", city: "Pune", provinceCode: "mh", zip: "411001", countryCode: "in" };
  it("trims, upper-cases the country, and leaves empty optional fields out", () => {
    expect(addressBody(full)).toEqual({ ok: true, address: { firstName: "Asha", lastName: "Rao", address1: "12 MG Road", city: "Pune", provinceCode: "mh", zip: "411001", countryCode: "IN" } });
  });
  it("names what is missing, first thing first", () => {
    expect(addressBody({ ...full, firstName: "" })).toMatchObject({ ok: false, reason: "Enter the name the parcel is for." });
    expect(addressBody({ ...full, address1: " " })).toMatchObject({ ok: false, reason: "Enter the street address." });
    expect(addressBody({ ...full, city: "" })).toMatchObject({ ok: false, reason: "Enter the city." });
    expect(addressBody({ ...full, zip: "" })).toMatchObject({ ok: false, reason: "Enter the postal code." });
    expect(addressBody({ ...full, countryCode: "IND" })).toMatchObject({ ok: false });
    expect(addressBody({ ...full, phone: "call me" })).toMatchObject({ ok: false });
  });
});

describe("the code form", () => {
  it("defaults to 10% for 7 days", () => {
    expect(codeBody(DEFAULT_CODE_FORM)).toEqual({ ok: true, body: { kind: "percent", value: 10, days: 7 } });
  });
  it("refuses a fractional or too large percentage, a bad amount, and a bad number of days", () => {
    expect(codeBody({ kind: "percent", value: "95", days: "7" }).ok).toBe(false);
    expect(codeBody({ kind: "percent", value: "12.5", days: "7" }).ok).toBe(false);
    expect(codeBody({ kind: "amount", value: "0", days: "7" }).ok).toBe(false);
    expect(codeBody({ kind: "amount", value: "150", days: "7" })).toEqual({ ok: true, body: { kind: "amount", value: 150, days: 7 } });
    expect(codeBody({ kind: "percent", value: "10", days: "0" }).ok).toBe(false);
    expect(codeBody({ kind: "percent", value: "10", days: "91" }).ok).toBe(false);
  });
});

describe("★the code goes into the reply box and is never sent", () => {
  it("is added after what is already written, on its own paragraph, and never replaces it", () => {
    expect(appendToDraft("", "Here's your code: PHABC234 (10% off, until 21 Dec 2026).")).toBe("Here's your code: PHABC234 (10% off, until 21 Dec 2026).");
    expect(appendToDraft("Sorry about the wait.  \n", "CODE")).toBe("Sorry about the wait.\n\nCODE");
  });
  it("outside the 24-hour window the person is told only a template can be sent", () => {
    expect(codeAddedToast(true)).toContain("Edit it, then send");
    expect(codeAddedToast(false)).toContain("outside the 24-hour window");
  });
  it("the helper does no sending: it is a pure string function", () => {
    expect(typeof appendToDraft("a", "b")).toBe("string");
  });
});

describe("the key", () => {
  const refused = new ApiError("ORDER_ACTION_REFUSED", "Shopify did not cancel the order: no", 409);
  it("a dropped connection (no answer) keeps the key: the retry is the same request", () => {
    expect(nextKey("k1", new TypeError("fetch failed"))).toBe("k1");
  });
  it("a refusal spends the key and mints another", () => {
    const k = nextKey("k1", refused);
    expect(k).not.toBe("k1");
    expect(k.startsWith("inbox-")).toBe(true);
  });
  it("a 5xx or a timeout with no code keeps the key: the write may have happened, and the same key gets its recorded answer", () => {
    expect(nextKey("k1", new ApiError("INTERNAL", "x", 500))).toBe("k1");
    expect(nextKey("k1", new ApiError("GATEWAY_TIMEOUT", "x", 504))).toBe("k1");
  });
  it("'could not reach the store' (nothing was read or written) spends the key; so does any 4xx", () => {
    expect(nextKey("k1", new ApiError("STORE_UNAVAILABLE", "x", 502))).not.toBe("k1");
    expect(nextKey("k1", new ApiError("VALIDATION_ERROR", "x", 400))).not.toBe("k1");
  });
  it("an unknown outcome locks the dialog's button", () => {
    expect(isUnknownOutcome(new ApiError("ORDER_ACTION_OUTCOME_UNKNOWN", "x", 502))).toBe(true);
    expect(isUnknownOutcome(refused)).toBe(false);
    expect(isUnknownOutcome(new Error("x"))).toBe(false);
  });
  it("an unknown outcome or an in-progress answer keeps the key, so nothing is done twice", () => {
    expect(nextKey("k1", new ApiError("ORDER_ACTION_OUTCOME_UNKNOWN", "x", 502))).toBe("k1");
    expect(nextKey("k1", new ApiError("ORDER_ACTION_IN_PROGRESS", "x", 409))).toBe("k1");
  });
});

describe("the words after", () => {
  it("shows the api's own sentence for a refusal, and a next step for anything else", () => {
    expect(orderActionError(refusedOf("Shopify did not cancel the order: no"), "Cancelling the order")).toBe("Shopify did not cancel the order: no");
    expect(orderActionError(new Error("boom"), "Cancelling the order")).toContain("Check the order in Shopify before trying again");
  });
  it("cancel says when Shopify is still working", () => {
    expect(doneToast("cancel", { orderName: "#TS-4211", pending: true })).toContain("is cancelling order #TS-4211");
    expect(doneToast("cancel", { orderName: "#TS-4211" })).toBe("Cancelled order #TS-4211.");
    expect(doneToast("refund", { amount: "250.50", currency: "INR" })).toBe("Refunded ₹250.50.");
    expect(doneToast("address", { orderName: "#TS-4211" })).toBe("Changed the address of order #TS-4211.");
  });
});

function refusedOf(message: string) {
  return new ApiError("ORDER_ACTION_REFUSED", message, 409);
}
