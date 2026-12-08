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
  it("a known refusal shows the api's own sentence; anything else is plain", () => {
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
  it("other 4xx show the api's own message; a parse error, a 5xx and a network error stay a retry", () => {
    expect(approvalFailure(new ApiError("NO_SUCH_STORE", "That store is not connected to this business.", 404))).toBe("That store is not connected to this business.");
    expect(approvalFailure(new ApiError("NO_STORE_CONNECTED", "Connect a store to this business first.", 400))).toBe("Connect a store to this business first.");
    expect(approvalFailure(new ApiError("FORBIDDEN", "Only users can access commerce data", 403))).toBe("Only users can access commerce data");
    expect(approvalFailure(new ApiError("PARSE_ERROR", "Unexpected token <", 404))).toBe("Please try again.");
    expect(approvalFailure(new ApiError("INTERNAL", "boom", 503))).toBe("Please try again.");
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
