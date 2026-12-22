import { describe, expect, it } from "vitest";
import { INDIAN_NUMBER_FORMAT, isIndianFormat } from "./settings-general";

describe("settings general", () => {
  it("the Indian format is en-IN only", () => {
    expect(isIndianFormat(INDIAN_NUMBER_FORMAT)).toBe(true);
    expect(isIndianFormat("en-US")).toBe(false);
    expect(isIndianFormat(undefined)).toBe(false);
  });
});
