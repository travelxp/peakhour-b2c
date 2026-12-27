import { describe, expect, it } from "vitest";
import { movedFromNotice, targetPhaseFromError } from "./whatsapp-connect-outcome";

describe("movedFromNotice (the number was taken from another business of the organisation)", () => {
  it("names the business that lost WhatsApp", () => {
    expect(movedFromNotice({ movedFromOtherBusiness: 1, movedFromBusinesses: [{ businessId: "b1", name: "Table Story" }] })).toBe(
      "This number was moved from Table Story; it no longer gets WhatsApp there.",
    );
  });
  it("names several, once each, and falls back when a business has no name", () => {
    expect(movedFromNotice({ movedFromOtherBusiness: 2, movedFromBusinesses: [{ businessId: "a", name: "A" }, { businessId: "b", name: "A" }] })).toContain("moved from A;");
    expect(movedFromNotice({ movedFromOtherBusiness: 1, movedFromBusinesses: [{ businessId: "a", name: null }] })).toContain("moved from another business;");
  });
  it("says nothing when nothing moved", () => {
    expect(movedFromNotice({})).toBeNull();
    expect(movedFromNotice({ movedFromOtherBusiness: 0 })).toBeNull();
  });
});

describe("targetPhaseFromError (GET /target-business is the SAME 404, STORE_NOT_LINKED, for an unlinked store AND a non-member)", () => {
  it("reads STORE_NOT_LINKED as not_linked (the one message), anything else as error; there is no separate non-member code to read", () => {
    expect(targetPhaseFromError({ code: "STORE_NOT_LINKED" })).toBe("not_linked");
    expect(targetPhaseFromError({ code: "NOT_MEMBER" })).toBe("error");
    expect(targetPhaseFromError({ code: "SERVER_ERROR" })).toBe("error");
    expect(targetPhaseFromError(null)).toBe("error");
  });
});
