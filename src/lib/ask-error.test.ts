import { describe, it, expect } from "vitest";
import { askErrorWords, askErrorRetryable, ASK_DAILY_LIMIT_WORDS, ASK_GENERIC_ERROR, ASK_NO_PLAN_WORDS, ASK_BUSY_WORDS, ASK_UNAVAILABLE_WORDS } from "./ask-error";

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
  it("★our AI service being down is said to be ours, with Retry, whether the request was refused or the stream failed", () => {
    for (const body of ['{"error":{"code":"AI_UNAVAILABLE","message":"x"}}', '{"code":"AI_UNAVAILABLE","message":"x","retryable":true}']) {
      expect(askErrorWords(new Error(body))).toBe(ASK_UNAVAILABLE_WORDS);
      expect(askErrorRetryable(new Error(body))).toBe(true);
    }
    expect(ASK_UNAVAILABLE_WORDS).toMatch(/on our side/);
    expect(ASK_UNAVAILABLE_WORDS).not.toMatch(/credit|balance|Peaks/i);
    expect(askErrorWords(new Error('{"code":"AI_BUSY"}'))).toBe(ASK_BUSY_WORDS);
  });
  it("no plan offers no retry", () => expect(askErrorRetryable(new Error("PLAN_INACTIVE"))).toBe(false));
  it("anything else keeps the general sentence and Retry", () => {
    expect(askErrorWords(new Error("boom"))).toBe(ASK_GENERIC_ERROR);
    expect(askErrorWords(undefined)).toBe(ASK_GENERIC_ERROR);
    expect(askErrorRetryable(new Error("RATE_LIMITED"))).toBe(true);
  });
});
