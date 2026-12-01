import { describe, expect, it } from "vitest";
import {
  canDeclareForBusiness,
  declarationBannerScope,
  declarationGateFor,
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

describe("declarationGateFor (channel-aware)", () => {
  const states = ["ok", "unknown", "missing", "superseded", "incomplete"] as const;
  it("gates Meta on every not-ok state the api reported, and lets ok and unknown through", () => {
    expect(states.map((s) => declarationGateFor("meta", s))).toEqual([false, false, true, true, true]);
  });
  it("never gates Google or LinkedIn", () => {
    for (const s of states) {
      expect(declarationGateFor("google", s)).toBe(false);
      expect(declarationGateFor("linkedin", s)).toBe(false);
    }
  });
});

describe("declarationBannerScope", () => {
  it("is all for missing/superseded with any channel connected", () => {
    expect(declarationBannerScope("missing", { meta: false, any: true })).toBe("all");
    expect(declarationBannerScope("superseded", { meta: true, any: true })).toBe("all");
  });
  it("is meta for incomplete with Meta connected, and hidden for incomplete on other channels", () => {
    expect(declarationBannerScope("incomplete", { meta: true, any: true })).toBe("meta");
    expect(declarationBannerScope("incomplete", { meta: false, any: true })).toBeNull();
  });
  it("is hidden for ok, unknown and no channel", () => {
    expect(declarationBannerScope("ok", { meta: true, any: true })).toBeNull();
    expect(declarationBannerScope("unknown", { meta: true, any: true })).toBeNull();
    expect(declarationBannerScope("missing", { meta: false, any: false })).toBeNull();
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
