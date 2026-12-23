import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import { isRefusal, nowBody } from "./publish-now";

describe("isRefusal: may the screen say nothing was published?", () => {
  it("yes when the api said no", () => {
    expect(isRefusal(new ApiError("PLAN_LIMIT", "No room", 402))).toBe(true);
    expect(isRefusal(new ApiError("X_LINKS_OFF", "Links are off", 409))).toBe(true);
  });
  it("no while the first press of the same post is still being written", () => {
    expect(isRefusal(new ApiError("IDEMPOTENCY_IN_PROGRESS", "Still being created", 409))).toBe(false);
  });
  it("no after a server error or a lost connection", () => {
    expect(isRefusal(new ApiError("INTERNAL", "Boom", 500))).toBe(false);
    expect(isRefusal(new TypeError("Failed to fetch"))).toBe(false);
  });
});

describe("nowBody: dated on the zone it is given (TZONE review)", () => {
  it("carries the business zone the caller read, with no held fallback", () => {
    const body = nowBody({ source: { sourceType: "ad_hoc", sourceTextHash: "h" }, channels: [], timezone: "Asia/Dubai" });
    expect(body.timezone).toBe("Asia/Dubai");
    // @ts-expect-error the zone is required: a caller with none must say so, not fall back to a held UTC
    expect(() => nowBody({ source: { sourceType: "ad_hoc", sourceTextHash: "h" }, channels: [] })).not.toThrow();
  });
});
