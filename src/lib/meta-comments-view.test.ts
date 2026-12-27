import { describe, it, expect } from "vitest";
import { ApiError } from "@/lib/api";
import { commentsErrorMessage, replyBlocker } from "./meta-comments-view";

describe("replyBlocker", () => {
  it("blocks an empty or blank reply", () => {
    expect(replyBlocker("   ", "facebook")).not.toBeNull();
    expect(replyBlocker("Thanks", "facebook")).toBeNull();
  });
  it("counts UTF-16 units like the api's own limit, so an emoji is two", () => {
    expect(replyBlocker("\u{1F600}".repeat(1100), "instagram")).toBeNull();
    expect(replyBlocker("\u{1F600}".repeat(1101), "instagram")).toContain("2,200");
  });
  it("Instagram's limit is lower than Facebook's", () => {
    const t = "a".repeat(3000);
    expect(replyBlocker(t, "instagram")).toContain("2,200");
    expect(replyBlocker(t, "facebook")).toBeNull();
  });
});

describe("commentsErrorMessage", () => {
  const e = (code: string, status = 400, message = "raw") => new ApiError(code, message, status, "req_1");
  it("known codes read as plain English", () => {
    expect(commentsErrorMessage(e("META_NOT_CONNECTED", 404), "x")).toContain("Connect");
    expect(commentsErrorMessage(e("FORBIDDEN", 403), "x")).toContain("admin");
    expect(commentsErrorMessage(e("COMMENT_NOT_FOUND", 404), "x")).toContain("gone");
  });
  it("the api's reconnect codes point at Connected accounts and never show the raw text", () => {
    for (const code of ["NEEDS_REAUTH", "META_PERMISSION_MISSING", "CAPABILITY_SCOPE_MISSING"]) {
      const m = commentsErrorMessage(e(code, 409, "(#200) Requires pages_manage_engagement permission"), "x");
      expect(m).toContain("Connected accounts");
      expect(m).not.toContain("#200");
    }
  });
  it("rate limits and an unreachable Meta say try again", () => {
    expect(commentsErrorMessage(e("RATE_LIMITED", 429), "x")).toContain("minute");
    expect(commentsErrorMessage(e("META_UNAVAILABLE", 502), "x")).toContain("Try again");
  });
  it("a code with no wording of its own is never decided by its message text", () => {
    expect(commentsErrorMessage(e("META_ERROR", 400, "needs permission"), "Could not")).toBe("Could not (reference req_1)");
    expect(commentsErrorMessage(e("OPERATION_FAILED"), "Could not")).toBe("Could not (reference req_1)");
    expect(commentsErrorMessage(new Error("boom"), "Could not")).toBe("Could not");
  });
});
