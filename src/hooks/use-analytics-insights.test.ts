import { describe, expect, it } from "vitest";
import { analyticsQuery } from "@/hooks/use-analytics-insights";

describe("analyticsQuery", () => {
  it("sends nothing when nothing was asked, so the default window is the api's own", () => {
    expect(analyticsQuery()).toBe("");
  });
  it("sends the window and the compare switch only when set", () => {
    expect(analyticsQuery(undefined, 28)).toBe("?window=28");
    expect(analyticsQuery(undefined, 7, true)).toBe("?window=7&compare=1");
    expect(analyticsQuery("123", undefined, false)).toBe("?propertyId=123");
  });
});
