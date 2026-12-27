import { describe, expect, it } from "vitest";
import type { UIMessage } from "ai";
import { answerMayBeArriving } from "./ask-workspace";

const user = { id: "u", role: "user", parts: [{ type: "text", text: "q" }] } as UIMessage;
const ai = { id: "a", role: "assistant", parts: [{ type: "text", text: "a" }] } as UIMessage;
const now = Date.parse("2026-12-22T12:00:00Z");

describe("answerMayBeArriving", () => {
  it("is true when the last message is the question", () => expect(answerMayBeArriving([user], undefined, now)).toBe(true));
  it("is true for a thread saved less than two minutes ago", () => expect(answerMayBeArriving([user, ai], "2026-12-22T11:58:30Z", now)).toBe(true));
  it("is false for an older answered thread, or when the age is unknown", () => {
    expect(answerMayBeArriving([user, ai], "2026-12-22T11:50:00Z", now)).toBe(false);
    expect(answerMayBeArriving([user, ai], undefined, now)).toBe(false);
    expect(answerMayBeArriving([user, ai], "not a date", now)).toBe(false);
  });
});