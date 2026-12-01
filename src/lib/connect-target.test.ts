import { describe, expect, it } from "vitest";
import { connectTargetNames, connectedToastMessage, switchedToastMessage } from "./connect-target";

describe("connect target wording", () => {
  it("names the business and the organization", () => {
    expect(connectTargetNames({ businessName: "Table Story", orgName: "Table Story Ltd", platformOrg: false })).toEqual({
      business: "Table Story",
      org: "Table Story Ltd",
    });
  });
  it("falls back to a neutral stand-in rather than a blank", () => {
    expect(connectTargetNames({ businessName: null, orgName: null, platformOrg: false })).toEqual({
      business: "this business",
      org: "this organization",
    });
  });
  it("connected toast names the business", () => {
    expect(connectedToastMessage("Facebook", "Table Story")).toBe("Facebook connected to Table Story.");
    expect(connectedToastMessage("Facebook", null)).toBe("Facebook connected.");
  });
  it("switch toast names business and organization", () => {
    expect(switchedToastMessage("Table Story", "Table Story Ltd")).toBe("Now working in Table Story (Table Story Ltd)");
    expect(switchedToastMessage(null, "Quests")).toBe("Now working in Quests");
  });
});
