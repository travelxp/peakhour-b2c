import { describe, expect, it } from "vitest";
import { needsYouAria, needsYouCount, needsYouLabel } from "./needs-you-label";

describe("the Needs you pill words", () => {
  it("shows zero as 0, never hides it", () => {
    expect(needsYouLabel(0, "ok")).toBe("Needs you · 0");
    expect(needsYouAria(0, "ok")).toMatch(/nothing on the Home list/);
  });
  it("shows a number", () => {
    expect(needsYouLabel(17, "ok")).toBe("Needs you · 17");
    expect(needsYouAria(1, "ok")).toBe("Needs you: 1 thing is waiting on you");
    expect(needsYouAria(2, "ok")).toBe("Needs you: 2 things are waiting on you");
  });
  it("shows ? when the count cannot be read, never 0", () => {
    expect(needsYouLabel(null, "error")).toBe("Needs you · ?");
    expect(needsYouCount(null, "error")).toBe("?");
    expect(needsYouAria(null, "error")).toMatch(/could not be read/);
  });
  it("shows no number while the first read is in flight", () => {
    expect(needsYouLabel(null, "loading")).toBe("Needs you");
    expect(needsYouAria(null, "loading")).toMatch(/loading/);
  });
});
