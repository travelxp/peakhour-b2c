/** Safe-to-merge-first PR (MERGE BEFORE api#2755). Round 10 (CONTRACT, AC-TEST): every test-send code with its HTTP status and the words given. A code left out of the table, or reworded, fails here. */
import { describe, expect, it } from "vitest";
import { testErrorWords } from "@/lib/carts-ac";

const TABLE: { code: string; status: number; text: string; profileLink: boolean }[] = [
  { code: "NO_PROFILE_PHONE", status: 409, text: "There is no verified phone number for you, so there is nowhere to send the test. Add and verify your number in the Peakhour Console, under Settings › WhatsApp. Nothing was sent.", profileLink: true },
  { code: "PROFILE_PHONE_NO_COUNTRY", status: 409, text: "Your number has no country code. Verify it with + and the country code in the Peakhour Console, under Settings › WhatsApp. Nothing was sent.", profileLink: true },
  { code: "NOT_READY", status: 409, text: "The cart reminder can't be sent yet: WhatsApp isn't connected or the message isn't approved. Nothing was sent.", profileLink: false },
  { code: "READINESS_UNKNOWN", status: 503, text: "We couldn't check WhatsApp just now, so the test was not sent. Try again.", profileLink: false },
  { code: "LIMIT_UNKNOWN", status: 503, text: "We couldn't check how many tests you've sent today, so the test was not sent. Try again.", profileLink: false },
  { code: "STOPPED", status: 409, text: "Sending is stopped for this business (the emergency stop is on), so no test can go out. Nothing was sent.", profileLink: false },
  { code: "RATE_LIMITED", status: 429, text: "You've sent 5 tests in the last day, which is the limit. Try again tomorrow. Nothing was sent.", profileLink: false },
  { code: "NO_PLAN", status: 409, text: "This store has no active plan, so the test can't be sent. Choose a plan to carry on. Nothing was sent.", profileLink: false },
  { code: "STORE_DETAILS_MISSING", status: 409, text: "Your store's name or web address is missing, so the test can't be sent. Nothing was sent.", profileLink: false },
  { code: "SEND_REJECTED", status: 502, text: "WhatsApp refused the test, so it was not sent. Check your WhatsApp account and the message template, then try again.", profileLink: false },
  { code: "PHONE_OPTED_OUT", status: 409, text: "This number has asked Peakhour to stop sending messages, so the test can't go to it. Nothing was sent.", profileLink: false },
  { code: "SEND_FAILED", status: 502, text: "We couldn't confirm that the test was sent. Check your phone before you try again.", profileLink: false },
];

describe("test send codes (round 10)", () => {
  it("the table has all twelve codes", () => expect(TABLE).toHaveLength(12));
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

describe("retired", () => {
  it("PROFILE_PHONE_COUNTRY_UNKNOWN is never sent: it has no words of its own", () => {
    expect(testErrorWords("PROFILE_PHONE_COUNTRY_UNKNOWN", 409).text).toBe("The test was not sent. Try again.");
  });
});

describe("no code says 'Nothing was charged' (it was wrong for an unconfirmed send)", () => {
  it("none of the table, the unknown-code line or the status lines do", () => {
    for (const r of TABLE) expect(testErrorWords(r.code, r.status).text).not.toMatch(/charged/i);
    for (const st of [undefined, 500, 502, 404, 400]) expect(testErrorWords(undefined, st).text).not.toMatch(/charged/i);
  });
  it("an unknown code on a 5xx or with no status says the outcome is unknown", () => {
    expect(testErrorWords("NEW_CODE", 503).text).toMatch(/could not confirm/);
    expect(testErrorWords(undefined).text).toMatch(/could not confirm/);
  });
});
