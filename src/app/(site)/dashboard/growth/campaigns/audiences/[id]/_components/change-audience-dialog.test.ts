import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import { reviseErrorMessage, splitValues } from "./change-audience-dialog";

describe("Change…: what is sent", () => {
  it("commas or lines, blanks dropped, a repeat in any case kept once and in the order typed", () => {
    expect(splitValues("HR, admin ,, HR\nOffice managers")).toEqual(["HR", "admin", "Office managers"]);
    expect(splitValues("  ")).toEqual([]);
  });
});

describe("Change…: what is said when it is refused", () => {
  it("each refusal says what to do", () => {
    expect(reviseErrorMessage(new ApiError("NO_CHANGE", "m", 409))).toBe("That is what this audience already says.");
    expect(reviseErrorMessage(new ApiError("LIBRARY_FULL", "This business already has 500 audiences.", 409))).toContain("500");
    expect(reviseErrorMessage(new ApiError("FORBIDDEN", "m", 403))).toBe("Viewers can't change an audience.");
    expect(reviseErrorMessage(new Error("boom"))).toContain("Nothing was changed");
  });
});
