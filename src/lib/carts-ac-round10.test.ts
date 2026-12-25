/** Round 10 (CONTRACT, AC-TEST): every test-send code with its HTTP status and the words given. A code left out of the table, or reworded, fails here. */
import { describe, expect, it } from "vitest";
import { testErrorWords, setupSteps, TEST_UNREAD_LINE } from "@/lib/carts-ac";

const TABLE: { code: string; status: number; text: string; profileLink: boolean }[] = [
  { code: "NO_PROFILE_PHONE", status: 409, text: "There is no verified phone number on your Peakhour profile, so there is nowhere to send the test. Add and verify your number in your profile. Nothing was sent.", profileLink: true },
  { code: "PROFILE_PHONE_NO_COUNTRY", status: 409, text: "Add your number with + and the country code to your Peakhour profile, then verify it. Nothing was sent.", profileLink: true },
  { code: "PROFILE_PHONE_COUNTRY_UNKNOWN", status: 409, text: "We don't recognise the country code on your Peakhour profile number. Check the number, then verify it again. Nothing was sent.", profileLink: true },
  { code: "NOT_READY", status: 409, text: "The cart reminder can't be sent yet: WhatsApp isn't connected or the message isn't approved. Nothing was sent.", profileLink: false },
  { code: "READINESS_UNKNOWN", status: 503, text: "We couldn't check WhatsApp just now, so the test was not sent. Try again.", profileLink: false },
  { code: "LIMIT_UNKNOWN", status: 503, text: "We couldn't check how many tests you've sent today, so the test was not sent. Try again.", profileLink: false },
  { code: "STOPPED", status: 409, text: "Sending is stopped for this business (the emergency stop is on), so no test can go out. Nothing was sent.", profileLink: false },
  { code: "RATE_LIMITED", status: 429, text: "You've sent 5 tests in the last day, which is the limit. Try again tomorrow. Nothing was sent.", profileLink: false },
  { code: "SEND_FAILED", status: 502, text: "We couldn't confirm that the test was sent. Check your phone before you try again.", profileLink: false },
];

describe("test send codes (round 10)", () => {
  it("the table has all nine codes", () => expect(TABLE).toHaveLength(9));
  for (const row of TABLE) {
    it(`${row.code} (${row.status}) says the given words`, () => {
      const w = testErrorWords(row.code, row.status);
      expect(w.text).toBe(row.text);
      expect(w.profileLink).toBe(row.profileLink);
      // the code decides, not the status: a different status gives the same words
      expect(testErrorWords(row.code, undefined).text).toBe(row.text);
    });
  }
  it("a 503 code is a retry, never 'not ready'", () => {
    for (const c of ["READINESS_UNKNOWN", "LIMIT_UNKNOWN"]) expect(testErrorWords(c, 503).text).not.toMatch(/isn't connected|not ready/i);
  });
  it("the old codes keep their words", () => {
    expect(testErrorWords("OWNER_ONLY").text).toMatch(/owner/);
    expect(testErrorWords("FORBIDDEN").text).toMatch(/Viewers/);
  });
});

describe("a part that could not be read", () => {
  it("failed.test makes the test step 'could not check', not todo or done", () => {
    const s = setupSteps({ ready: "ready", test: null, failed: { test: { reason: "unavailable" } } });
    expect(s.find((x) => x.key === "test")?.state).toBe("unknown");
    expect(setupSteps({ ready: "ready", test: null }).find((x) => x.key === "test")?.state).toBe("todo");
  });
  it("the unread line says couldn't check, never none", () => {
    expect(TEST_UNREAD_LINE).toMatch(/couldn't check/);
    expect(TEST_UNREAD_LINE).not.toMatch(/no number|none/i);
  });
});
