import { describe, expect, it } from "vitest";
import { readOrderRequest } from "./order-request";

const ID = "a1b2c3d4e5f60718293a4b5c";
const base = { id: ID, kind: "address", state: "waiting", title: "Wants a new delivery address", orderLabel: "#1007", approveLabel: "Allow once", confirm: "Changes the address.", can: { approve: true } };

describe("readOrderRequest: the order the label opens", () => {
  it("keeps a real order and store id", () => {
    const r = readOrderRequest({ ...base, orderId: ID, storeId: "b1b2c3d4e5f60718293a4b5c" });
    expect(r?.orderId).toBe(ID);
    expect(r?.storeId).toBe("b1b2c3d4e5f60718293a4b5c");
  });
  it.each([["a Shopify gid", "gid://shopify/Order/5001"], ["a short number", "123"], ["a number", 123], ["empty", ""], ["missing", undefined]])("%s is no order id (the link stays the plain Orders page)", (_n, bad) => {
    const r = readOrderRequest({ ...base, orderId: bad, storeId: bad });
    expect(r?.orderId).toBeNull();
    expect(r?.storeId).toBeNull();
  });
});
