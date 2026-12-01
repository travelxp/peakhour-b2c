import { describe, expect, it } from "vitest";
import {
  canDeclareForBusiness,
  declarationGateState,
  declarationNeedsConfirming,
  declarationWhyLine,
  isDeclarationRefusal,
} from "./ads-declaration-gate";

describe("declarationGateState", () => {
  it("passes the api's four states through", () => {
    for (const state of ["ok", "missing", "superseded", "incomplete"] as const) {
      expect(declarationGateState({ state })).toBe(state);
    }
  });
  it("treats an absent or unrecognised field as unknown", () => {
    expect(declarationGateState(undefined)).toBe("unknown");
    expect(declarationGateState(null)).toBe("unknown");
    expect(declarationGateState({ state: "weird" } as never)).toBe("unknown");
  });
});

describe("declarationNeedsConfirming", () => {
  it("gates only on a state the api said would be refused", () => {
    expect(declarationNeedsConfirming("ok")).toBe(false);
    expect(declarationNeedsConfirming("unknown")).toBe(false);
    for (const s of ["missing", "superseded", "incomplete"] as const) expect(declarationNeedsConfirming(s)).toBe(true);
  });
});

describe("copy and refusals", () => {
  it("says why a superseded declaration cannot be used", () => {
    expect(declarationWhyLine("superseded")).toBe("The wording changed, so your earlier answer can't be used.");
    expect(declarationWhyLine("ok")).toBe("");
  });
  it("recognises the declaration refusals only", () => {
    expect(isDeclarationRefusal("DECLARATION_SUPERSEDED")).toBe(true);
    expect(isDeclarationRefusal("DECLARATION_MISSING")).toBe(true);
    expect(isDeclarationRefusal("CURRENCY_MISMATCH")).toBe(false);
    expect(isDeclarationRefusal(undefined)).toBe(false);
  });
  it("lets owners and admins declare, and members see who can", () => {
    expect(canDeclareForBusiness("owner")).toBe(true);
    expect(canDeclareForBusiness("admin")).toBe(true);
    expect(canDeclareForBusiness("member")).toBe(false);
    expect(canDeclareForBusiness(null)).toBe(true);
  });
});
