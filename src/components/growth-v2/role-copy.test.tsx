/**
 * The words about saving a plan change follow the signed-in role (GM-3b): an owner or admin's change applies at once, anyone else's is
 * confirmed on WhatsApp, and while the organisations are still loading nothing is said that could be wrong.
 */
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const h = vi.hoisted(() => ({ orgs: undefined as undefined | Array<{ _id: string; role: string }> }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "biz-1" }, org: { _id: "org-1" }, orgs: h.orgs }) }));

import { ChangeNote } from "./change-note";
import { useCanSpend } from "@/hooks/use-can-spend";
import { changeNote, checkItNote, describeNote, dialogWords, endGoalNote } from "@/lib/growth-v2-role";
import { sendErrorMessage } from "@/lib/growth-v2-firstrun";
import { ApiError } from "@/lib/api";

const as = (role: string | undefined) => (h.orgs = role === undefined ? [] : [{ _id: "org-1", role }]);
function Show() {
  return <>{String(useCanSpend())}</>;
}
const probe = (): boolean | undefined => {
  const out = renderToStaticMarkup(<Show />);
  return out === "undefined" ? undefined : out === "true";
};

describe("useCanSpend has three answers", () => {
  it("true for an owner and an admin, false for anyone else, undefined while the role is not loaded", () => {
    as("owner");
    expect(probe()).toBe(true);
    as("admin");
    expect(probe()).toBe(true);
    for (const r of ["editor", "viewer", "support"]) {
      as(r);
      expect(probe(), r).toBe(false);
    }
    // still loading: no organisations yet
    h.orgs = [];
    expect(probe()).toBeUndefined();
    h.orgs = undefined;
    expect(probe()).toBeUndefined();
    // loaded, but this organisation or its role cannot be found: false, never a button dead forever with no reason
    h.orgs = [{ _id: "other-org", role: "owner" }];
    expect(probe()).toBe(false);
    h.orgs = [{ _id: "org-1", role: "" }];
    expect(probe()).toBe(false);
  });
});

describe("the change note per role", () => {
  it("an owner or admin is told it applies right away; an editor or viewer that WhatsApp confirms it first; nobody is told anything while loading", () => {
    as("owner");
    expect(renderToStaticMarkup(<ChangeNote />)).toBe("A change you save applies right away.");
    as("admin");
    expect(renderToStaticMarkup(<ChangeNote />)).toBe("A change you save applies right away.");
    for (const r of ["editor", "viewer"]) {
      as(r);
      expect(renderToStaticMarkup(<ChangeNote />), r).toBe("A change is confirmed on WhatsApp first.");
    }
    as(undefined);
    expect(renderToStaticMarkup(<ChangeNote />)).toBe("");
  });
});

describe("every role-aware sentence, per answer", () => {
  it("never promises an owner a WhatsApp step, nor an editor an immediate save, and says nothing wrong while unknown", () => {
    const owner = [changeNote(true), describeNote(true), checkItNote(true), endGoalNote("Hotels", true), dialogWords(true).description, dialogWords(true).label].join(" | ");
    expect(owner).not.toMatch(/WhatsApp|confirm/i);
    expect(endGoalNote("Hotels", true)).toBe("Hotels stops spending as soon as you end it.");
    expect(dialogWords(true).label).toBe("Save change");
    const editor = [changeNote(false), describeNote(false), checkItNote(false), endGoalNote("Hotels", false), dialogWords(false).description].join(" | ");
    expect(editor).toMatch(/WhatsApp/);
    expect(editor).not.toMatch(/right away|as soon as|save it/i);
    expect(dialogWords(false).label).toBe("Send for confirmation");
    expect(endGoalNote("Hotels", false)).toBe("Hotels stops spending once you confirm on WhatsApp.");
    const unknown = [changeNote(undefined), describeNote(undefined), checkItNote(undefined), endGoalNote("Hotels", undefined), dialogWords(undefined).description].join(" | ");
    expect(unknown).not.toMatch(/WhatsApp|right away|as soon as/i);
    expect(changeNote(undefined)).toBe("");
  });
});

describe("what a failed Start plan says", () => {
  it("says nothing about a link, a code or a verified number, and drops the codes /onboarding/start cannot return", () => {
    expect(sendErrorMessage(new ApiError("SIGNAL_NOT_READY", "x", 409))).toBe("Finish setting up the conversion signal (or accept running without one) before the plan can start.");
    for (const code of ["NO_VERIFIED_CONTACT", "LINK_BUSY", "SEND_FAILED"]) {
      expect(sendErrorMessage(new ApiError(code, "x", 422)), code).toBe("We could not start the plan. Try again in a moment.");
    }
    for (const code of ["SIGNAL_NOT_READY", "NO_TIME_ZONE", "ALREADY_ACTIVE", "NOT_AUTHORISED", "UNKNOWN_APPROVER"]) {
      expect(sendErrorMessage(new ApiError(code, "x", 409)), code).not.toMatch(/link|code and|verified number|WhatsApp/i);
    }
  });
});
