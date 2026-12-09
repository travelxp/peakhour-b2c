import { describe, it, expect } from "vitest";
import { askErrorWords, askErrorRetryable, ASK_DAILY_LIMIT_WORDS, ASK_GENERIC_ERROR, ASK_NO_PLAN_WORDS } from "./ask-error";

describe("what Ask says when a request is refused", () => {
  it("a daily limit says it resets within a day, and offers no retry", () => {
    const e = new Error('{"error":{"code":"ASK_DAILY_LIMIT","message":"x"}}');
    expect(askErrorWords(e)).toBe(ASK_DAILY_LIMIT_WORDS);
    expect(ASK_DAILY_LIMIT_WORDS).toMatch(/within a day/);
    expect(askErrorRetryable(e)).toBe(false);
  });
  it("no plan is its own sentence", () => {
    expect(askErrorWords(new Error('{"code":"PLAN_INACTIVE"}'))).toBe(ASK_NO_PLAN_WORDS);
  });
  it("anything else keeps the general sentence and Retry", () => {
    expect(askErrorWords(new Error("boom"))).toBe(ASK_GENERIC_ERROR);
    expect(askErrorWords(undefined)).toBe(ASK_GENERIC_ERROR);
    expect(askErrorRetryable(new Error("RATE_LIMITED"))).toBe(true);
  });
});
