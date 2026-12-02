import { describe, expect, it } from "vitest";
import { CANNOT_START_PLAN, canSpendRole } from "@/lib/growth-v2-role";
import { sendErrorMessage } from "@/lib/growth-v2-firstrun";
import { ApiError } from "@/lib/api";

describe("who may start or change the plan in the app (GM-3)", () => {
  it("an owner and an admin may; an editor, a viewer, any other role and none may not", () => {
    expect(canSpendRole("owner")).toBe(true);
    expect(canSpendRole("admin")).toBe(true);
    for (const r of ["editor", "viewer", "support", "", undefined]) expect(canSpendRole(r), String(r)).toBe(false);
  });
  it("says why, in the owner's words", () => {
    expect(CANNOT_START_PLAN).toBe("Only an owner or admin can start the plan.");
  });
  it("a refusal for the role reads the same sentence", () => {
    expect(sendErrorMessage(new ApiError("NOT_AUTHORISED", "x", 403))).toBe(CANNOT_START_PLAN);
  });
});
