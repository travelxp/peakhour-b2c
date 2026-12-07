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

describe("targetPhaseFromError (GET /target-business is a 404 for an unlinked store AND a non-member)", () => {
  it("reads NOT_MEMBER as not_member, STORE_NOT_LINKED as not_linked, anything else as error", () => {
    expect(targetPhaseFromError({ code: "NOT_MEMBER" })).toBe("not_member");
    expect(targetPhaseFromError({ code: "STORE_NOT_LINKED" })).toBe("not_linked");
    expect(targetPhaseFromError({ code: "SERVER_ERROR" })).toBe("error");
    expect(targetPhaseFromError(null)).toBe("error");
  });
});
