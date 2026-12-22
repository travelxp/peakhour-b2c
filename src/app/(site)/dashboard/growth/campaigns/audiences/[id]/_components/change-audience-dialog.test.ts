import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import { fromCampaign, reviseErrorMessage, splitValues, valuesToSend } from "./change-audience-dialog";

describe("Change…: what is sent", () => {
  it("one value per line, blanks dropped, a repeat in any case kept once and in the order typed", () => {
    expect(splitValues("HR\nadmin\n\nHR\nOffice managers")).toEqual(["HR", "admin", "Office managers"]);
    expect(splitValues("  ")).toEqual([]);
  });
  it("★a comma stays part of the value: one job title is not split into two", () => {
    expect(splitValues("Director, Human Resources")).toEqual(["Director, Human Resources"]);
    expect(valuesToSend(["Director, Human Resources", "Head of People"], undefined)).toEqual(["Director, Human Resources", "Head of People"]);
    expect(valuesToSend(["a"], "Director, Human Resources\nHead of People")).toEqual(["Director, Human Resources", "Head of People"]);
  });
  it("a captured audience (user_defined, no correction yet) is the one whose exact choices are matched again", () => {
    expect(fromCampaign({ source: "user_defined", userEdits: [] })).toBe(true);
    expect(fromCampaign({ source: "user_defined", userEdits: [{ at: "2026-12-01T00:00:00Z", attribute: "geo" }] })).toBe(false);
    expect(fromCampaign({ source: "generated" })).toBe(false);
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
