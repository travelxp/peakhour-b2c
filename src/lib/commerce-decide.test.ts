import { describe, it, expect } from "vitest";
import { ApiError } from "@/lib/api";
import { approvalFailure, approvalToast, canActOnPrices, canDecidePrices, rejectReason } from "./commerce-decide";
import { leftOutLines, planFacts } from "./markdown-test";

describe("canDecidePrices (OA5-1)", () => {
  it("is an owner or admin only", () => {
    expect(canDecidePrices("owner")).toBe(true);
    expect(canDecidePrices("admin")).toBe(true);
    expect(canDecidePrices("editor")).toBe(false);
    expect(canDecidePrices("viewer")).toBe(false);
    expect(canDecidePrices(undefined)).toBe(false);
    expect(canDecidePrices("constructor")).toBe(false);
  });
  it("the safety actions need an editor or above", () => {
    expect(canActOnPrices("editor")).toBe(true);
    expect(canActOnPrices("admin")).toBe(true);
    expect(canActOnPrices("viewer")).toBe(false);
    expect(canActOnPrices(undefined)).toBe(false);
  });
});

describe("approvalToast (OA5-2)", () => {
  it("never calls a not-supported approval a success", () => {
    const t = approvalToast({ approvalStatus: "approved", offer: { state: "not_supported", message: "Offers are created in Shopify stores only, so nothing was set up. Your approval is saved." } });
    expect(t.tone).toBe("info");
    expect(t.title).toMatch(/Nothing was changed/);
  });
  it("says set up only for created or existing", () => {
    expect(approvalToast({ offer: { state: "created" } })).toEqual({ tone: "success", title: "Promotion approved and set up" });
    expect(approvalToast({ offer: { state: "exists" } }).tone).toBe("success");
  });
  it("an ordinary recommendation or an unknown answer is saved, not a win", () => {
    expect(approvalToast({ approvalStatus: "approved" })).toEqual({ tone: "info", title: "Approval saved" });
    expect(approvalToast(undefined).tone).toBe("info");
    expect(approvalToast({ offer: { state: "something_new" } }).tone).toBe("info");
    expect(approvalToast({ offer: { state: "could_not_create", message: "We could not set up this offer just now. Your approval is saved." } }).description).toMatch(/could not set up/);
  });
  it("OFFER_NOT_READY shows the api's own sentence; anything else is plain", () => {
    expect(approvalFailure(new ApiError("OFFER_NOT_READY", "This offer is not ready: add a cost.", 422))).toBe("This offer is not ready: add a cost.");
    expect(approvalFailure(new ApiError("INTERNAL", "Mongo exploded at host x", 500))).toBe("Please try again.");
    expect(approvalFailure(new Error("Failed to fetch"))).toBe("Please try again.");
    expect(approvalFailure(new ApiError("NOT_AUTHORISED", "You do not have authority over ads", 403))).toBe("Only an owner or admin can change live prices.");
    expect(approvalFailure(null)).toBe("Please try again.");
  });
  it("a decided, no-longer-pending or missing item says so with no retry; the api's real messages", () => {
    expect(approvalFailure(new ApiError("CONFLICT", "Action is approved, can't be approved", 409))).toBe("This was already decided, so it can't be approved again. The list will refresh.");
    expect(approvalFailure(new ApiError("CONFLICT", "Recommendation is already rejected", 409))).toMatch(/already decided/);
    expect(approvalFailure(new ApiError("CONFLICT", "Recommendation is no longer pending", 409))).toBe("This is no longer waiting for approval. The list will refresh.");
    expect(approvalFailure(new ApiError("NOT_FOUND", "Recommendation not found", 404))).toBe("This no longer exists. The list will refresh.");
    expect(approvalFailure(new ApiError("NOT_FOUND", "Action not found", 404))).toMatch(/no longer exists/);
  });
  it("the offer-setup 409 is NOT 'already decided': the api's sentence, then a retry line", () => {
    expect(approvalFailure(new ApiError("CONFLICT", "This offer was approved but could not be set up.", 409))).toBe("This offer was approved but could not be set up. Please try again.");
  });
  it("every refusal code the approve routes send has its own plain sentence, never a retry", () => {
    const RETRY = /try again/i;
    const cases: Array<[string, number, string]> = [
      ["NO_SUCH_STORE", 404, "That store is not connected to this business."],
      ["NO_STORE_CONNECTED", 400, "Connect a store to this business first."],
      ["BAD_STORE_ID", 400, "That store could not be found. Pick a store from the list."],
      ["FORBIDDEN", 403, "Your role can't approve this."],
      ["NO_ORG", 400, "Choose a business first."],
      ["NO_BUSINESS", 400, "Choose a business first."],
      ["BAD_REQUEST", 400, "No business is selected. Pick one, then approve this again."],
      ["UNAUTHORIZED", 401, "You have been signed out. Sign in again to approve this."],
    ];
    expect(approvalFailure(new ApiError("CSRF_MISSING", "x", 403))).toBe("Reload the page and try again.");
    expect(approvalFailure(new ApiError("CSRF_INVALID", "x", 403))).toBe("Reload the page and try again.");
    for (const [code, status, sentence] of cases) {
      const got = approvalFailure(new ApiError(code, "api words, ignored", status));
      expect(got).toBe(sentence);
      if (code !== "BAD_REQUEST") expect(got).not.toMatch(RETRY);
    }
  });
  it("an unknown code, 4xx or CONFLICT gets the non-retry sentence and not the api's raw words", () => {
    const unknown = "This could not be approved, and nothing was changed.";
    expect(approvalFailure(new ApiError("SOMETHING_NEW", "raw internal words", 422))).toBe(unknown);
    expect(approvalFailure(new ApiError("CONFLICT", "Something else is wrong", 409))).toBe(unknown);
    expect(approvalFailure(new ApiError("WHATEVER", "x", 409))).toBe(unknown);
    expect(approvalFailure(new ApiError("hasOwnProperty", "x", 400))).toBe(unknown);
  });
  it("only a network error, a 5xx, a parse error or a 429 point to another go", () => {
    expect(approvalFailure(new ApiError("PARSE_ERROR", "Unexpected token <", 404))).toBe("Please try again.");
    expect(approvalFailure(new ApiError("INTERNAL", "boom", 503))).toBe("Please try again.");
    expect(approvalFailure(new ApiError("INTERNAL", "boom", 500))).toBe("Please try again.");
    expect(approvalFailure(new TypeError("Failed to fetch"))).toBe("Please try again.");
    expect(approvalFailure(new ApiError("RATE_LIMITED", "slow", 429))).toMatch(/try again/);
  });
});

describe("rejectReason (OA5-3)", () => {
  it("is absent when blank and trimmed otherwise", () => {
    expect(rejectReason("   ")).toBeUndefined();
    expect(rejectReason("  too deep ")).toBe("too deep");
    expect(rejectReason("x".repeat(600))).toHaveLength(200);
  });
});

describe("leftOutLines (OA1-8, H1)", () => {
  it("names the cost fix and the fees count from the api's numbers", () => {
    const f = planFacts({ depthLeftOut: { noCost: 3, belowFloor: 1 }, feesBlocked: 2 });
    expect(leftOutLines(f)).toEqual([
      "3 products stay out of a deeper test because no cost per item is set. Set cost per item to include them.",
      "1 product stays out of a deeper test because it would sell below your margin floor at that discount.",
      "2 products wait for channel fees. Set your channel fees so we can check their margin.",
    ]);
  });
  it("is silent at zero and on an older api", () => {
    expect(leftOutLines(planFacts({}))).toEqual([]);
    expect(leftOutLines(planFacts({ depthLeftOut: null, feesBlocked: 0 }))).toEqual([]);
    expect(leftOutLines(planFacts({ feesBlocked: 1 }))).toEqual(["1 product waits for channel fees. Set your channel fees so we can check its margin."]);
  });
});

describe("dashboard approve charge fields and refusals (SO6)", () => {
  it("says the exact Peaks charged (2 decimals at most, no currency), only when the answer says charged", () => {
    expect(approvalToast({ offer: { state: "created" }, charged: true, peaks: 17 }).description).toBe("17 Peaks charged.");
    expect(approvalToast({ offer: { state: "created" }, charged: true, peaks: 12.5 }).description).toBe("12.5 Peaks charged.");
    expect(approvalToast({ offer: { state: "created" }, charged: true, peaks: 1 }).description).toBe("1 Peak charged.");
    expect(approvalToast({ offer: { state: "created" }, charged: true, peaks: 12.345 }).description).toBe("12.35 Peaks charged.");
    expect(approvalToast({ offer: { state: "created" }, charged: true }).description).toBe("Peaks were charged.");
    expect(approvalToast({ offer: { state: "created" }, charged: true, peaks: 17 }).description).not.toMatch(/[₹£$]/);
    expect(approvalToast({ offer: { state: "created" }, charged: false, peaks: 15 }).description).toBeUndefined();
    expect(approvalToast({ offer: { state: "created" } }).description).toBeUndefined();
    expect(approvalToast({ offer: { state: "not_supported", message: "Saved." }, charged: true, peaks: 20 }).description).toBe("Saved. 20 Peaks charged.");
  });
  it("a refusal that carries the charge says it; one without says nothing about Peaks", () => {
    expect(approvalFailure(new ApiError("CONFLICT", "Could not be set up.", 409, undefined, { charged: true, peaks: 15 }))).toContain("15 Peaks charged.");
    expect(approvalFailure(new ApiError("CONFLICT", "Could not be set up.", 409))).not.toContain("Peaks");
  });
  it("503 TRY_AGAIN offers a retry and says nothing was approved; APPROVAL_IN_PROGRESS says a press is running", () => {
    expect(approvalFailure(new ApiError("TRY_AGAIN", "x", 503))).toBe("We couldn't read this offer just now. Nothing was approved. Try again in a moment.");
    expect(approvalFailure(new ApiError("APPROVAL_IN_PROGRESS", "x", 409))).toContain("still being started");
  });
});
