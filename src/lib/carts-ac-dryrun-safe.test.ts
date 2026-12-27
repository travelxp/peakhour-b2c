/**
 * MERGE BEFORE api#2755 (2026-12-25). The Console on master crashed on `send_failed` (no case, so `w.what` threw), ignored `blocker`, and wrote an unconfirmed test as "Nothing was charged".
 * Every case is run against BOTH api shapes: today's (none of the new values) and the new one.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { whatsappTabFromParam, WHATSAPP_SETTINGS_HREF, WHATSAPP_SETTINGS_TAB, WHATSAPP_TAB_PARAM } from "@/lib/control-plane";
import { TEST_PROFILE_HREF, testErrorWords, profilePhoneReasonWords, TEST_MAYBE_LINE, TEST_FAILED_LINE, TEST_STATUS_WORDS, dryRunWords, dryRunNotice, dryRunBlockerWords, isUnreadCode, type DryRun, type DryVerdict } from "@/lib/carts-ac";

const fmt = (iso: string) => `T(${iso})`;
// every verdict the api can send (peakhour-api-ac-test cart-dry-run.ts DryRunVerdict) plus the client-only "off"
const VERDICTS: DryVerdict[] = ["remind_at", "no_consent", "no_phone", "opted_out", "quiet_hours", "over_cap", "too_old", "ordered", "not_due", "consent_read_failed", "send_failed", "covered_by_cart_button", "off"];
const TODAY = { leftAt: "2026-12-24T09:00:00Z", firstTime: false } as const;
const NEW = { leftAt: null, firstTime: null, reminded: true } as const;

describe("dryRunWords", () => {
  for (const verdict of VERDICTS) {
    for (const [shape, extra] of [["today's api", TODAY], ["new api", NEW]] as const) {
      it(`${verdict} (${shape}) gives words and never throws`, () => {
        const w = dryRunWords({ verdict, at: "2026-12-24T11:00:00Z", ...extra }, fmt);
        expect(w.what.length).toBeGreaterThan(0);
        expect(typeof w.why).toBe("string");
        const noAt = dryRunWords({ verdict, at: null, ...extra }, fmt);
        expect(noAt.what.length).toBeGreaterThan(0);
      });
    }
  }
  it("send_failed says it was not delivered", () => {
    expect(dryRunWords({ verdict: "send_failed", at: null, ...TODAY }, fmt)).toEqual({ what: "Not delivered", why: "WhatsApp couldn't deliver it" });
  });
  it("a verdict this screen does not know is plain words, never a crash", () => {
    const w = dryRunWords({ verdict: "brand_new" as DryVerdict, at: null, ...TODAY }, fmt);
    expect(w).toEqual({ what: "Not checked", why: "" });
  });
  it("firstTime null shows no first-time label; an ordered row invents no duration", () => {
    expect(dryRunWords({ verdict: "no_consent", at: null, firstTime: null, leftAt: null }, fmt).why).toBe("no WhatsApp consent");
    expect(dryRunWords({ verdict: "no_consent", at: null, firstTime: true, leftAt: null }, fmt).why).toMatch(/first-time/);
    expect(dryRunWords({ verdict: "ordered", at: "2026-12-24T10:00:00Z", firstTime: null, leftAt: null }, fmt).why).toBe("ordered T(2026-12-24T10:00:00Z)");
  });
  it("a Remind at is a promise only while sending: with reminders off it reads Would remind at", () => {
    expect(dryRunWords({ verdict: "remind_at", at: "x", ...TODAY }, fmt, fmt, false).what).toBe("Would remind at T(x)");
    expect(dryRunWords({ verdict: "remind_at", at: "x", ...TODAY }, fmt).what).toBe("Remind at T(x)");
  });
});

describe("dryRunNotice (today's api sends none of the fields: nothing is shown)", () => {
  it("today's shape gives no notice", () => {
    expect(dryRunNotice({})).toBe("");
    const today: DryRun = { checkouts: [] };
    expect(dryRunNotice(today as never)).toBe("");
  });
  it("stopped wins, then a blocker, then reminders off", () => {
    expect(dryRunNotice({ stopped: true, blocker: "no_plan", remindersOn: false })).toMatch(/Sending is stopped/);
    expect(dryRunNotice({ blocker: "no_plan", remindersOn: false })).toMatch(/no active plan/);
    expect(dryRunNotice({ remindersOn: false })).toMatch(/Reminders are off/);
    expect(dryRunNotice({ blocker: null, remindersOn: true, stopped: false })).toBe("");
  });
  it("every blocker code has its own words; unknown and plan_unknown say could not check; no_store_connection is the shared sentence", () => {
    for (const b of ["no_template", "no_whatsapp", "template_not_approved", "no_store_name", "no_plan"]) {
      const w = dryRunBlockerWords(b);
      expect(w, b).toMatch(/Reminders can't go yet/);
      expect(w, b).not.toMatch(/Something is stopping/);
    }
    for (const b of ["unknown", "plan_unknown"]) {
      expect(dryRunBlockerWords(b)).toMatch(/could not check/);
      expect(isUnreadCode(b)).toBe(true);
    }
    expect(dryRunBlockerWords("no_store_connection")).toBe("Peakhour can't read this store's checkouts. Reconnect Shopify.");
    expect(isUnreadCode("no_plan")).toBe(false);
    expect(dryRunBlockerWords("a_newer_code")).toMatch(/Something is stopping reminders/);
  });
});

import { notCountingWords, setupSteps, COUNTS_START_LINE, type Funnel } from "@/lib/carts-ac";
describe("notCountingWords: every code of the union", () => {
  const ALL = ["stopped", "off", "no_template", "no_whatsapp", "unknown", "template_not_approved", "no_store_name", "no_store_connection", "no_plan", "plan_unknown"] as NonNullable<Funnel["notCounting"]>[];
  it("null and absent (today's api) say nothing; every code has its own words", () => {
    expect(notCountingWords(null)).toBe("");
    expect(notCountingWords(undefined)).toBe("");
    for (const c of ALL) {
      expect(notCountingWords(c), c).not.toBe("");
      if (c !== "unknown" && c !== "plan_unknown") expect(notCountingWords(c), c).not.toMatch(/something is stopping/);
    }
    expect(notCountingWords("off")).toBe(COUNTS_START_LINE);
    expect(notCountingWords("no_store_connection")).toBe("Peakhour can't read this store's checkouts. Reconnect Shopify.");
    expect(notCountingWords("a_newer_code")).toMatch(/something is stopping/);
  });
});
describe("failed.test in the setup steps", () => {
  it("makes the test step 'unknown', never todo or done; today's api is unchanged", () => {
    const base = { ready: "ready", test: null };
    expect(setupSteps({ ...base, failed: { test: { reason: "unavailable" } } }).find((x) => x.key === "test")?.state).toBe("unknown");
    expect(setupSteps(base).find((x) => x.key === "test")?.state).toBe("todo");
  });
});

describe("review round 1 on #1156 (2026-12-25)", () => {
  it("the profile-phone link opens the Numbers tab, where VerifiedNumbers is drawn", () => {
    expect(TEST_PROFILE_HREF).toBe(WHATSAPP_SETTINGS_HREF);
    const url = new URL(TEST_PROFILE_HREF, "http://x");
    expect(whatsappTabFromParam(url.searchParams.get(WHATSAPP_TAB_PARAM))).toBe(WHATSAPP_SETTINGS_TAB);
    const page = readFileSync("src/app/(site)/dashboard/settings/whatsapp/page.tsx", "utf8");
    const at = page.indexOf("tab === WHATSAPP_SETTINGS_TAB");
    expect(at).toBeGreaterThan(0);
    expect(page.slice(at, at + 1500)).toContain("<VerifiedNumbers");
  });
  it("a recorded failed test says it was not delivered, never check your phone", () => {
    for (const w of [TEST_MAYBE_LINE, TEST_FAILED_LINE, TEST_STATUS_WORDS.failed]) {
      expect(w).not.toMatch(/phone|may not/i);
      expect(w).toMatch(/deliver/i);
    }
  });
  it("stopped and a store that could not be read: both sentences, the stop first", () => {
    for (const blocker of ["no_store_connection", "unknown", "plan_unknown"] as const) {
      const n = dryRunNotice({ stopped: true, blocker });
      expect(n).toMatch(/^Sending is stopped/);
      expect(n).toContain(dryRunBlockerWords(blocker));
    }
    expect(dryRunNotice({ stopped: true, blocker: "no_plan" })).not.toMatch(/no active plan/);
  });
});

describe("review round 2 on #1156 (2026-12-25)", () => {
  it("unknown and plan_unknown: could not check whether checkouts are being counted, never Not counting", () => {
    for (const c of ["unknown", "plan_unknown"] as const) {
      expect(notCountingWords(c)).toBe("We could not check whether checkouts are being counted.");
    }
    expect(notCountingWords("no_plan")).toMatch(/^Not counting:/);
  });
  it("an empty list: could not check says it without 'these rows'; with rows it keeps them", () => {
    for (const b of ["unknown", "plan_unknown"] as const) {
      expect(dryRunBlockerWords(b, true)).toBe("We could not check whether reminders can go.");
      expect(dryRunBlockerWords(b)).toMatch(/these rows/);
      expect(dryRunNotice({ blocker: b }, true)).toBe("We could not check whether reminders can go.");
    }
  });
  it("only an owner or admin can register a number: anyone else is told to ask an owner or admin and to enter the code themselves, with the link", () => {
    for (const code of ["NO_PROFILE_PHONE", "PROFILE_PHONE_NO_COUNTRY"]) {
      const w = testErrorWords(code, 409, false);
      expect(testErrorWords(code, 409, true).profileLink).toBe(true);
      expect(testErrorWords(code, 409).profileLink).toBe(true);
    }
    // only the holder can enter the code, whatever their role: the link stays (review 2026-12-25, round 4)
    for (const code of ["NO_PROFILE_PHONE", "PROFILE_PHONE_NO_COUNTRY"]) {
      expect(testErrorWords(code, 409, false)).toEqual({ text: "Ask an owner or admin to add your number in Settings › WhatsApp, then enter the code there yourself.", profileLink: true });
      expect(profilePhoneReasonWords(code, false)).toEqual({ text: "Ask an owner or admin to add your number in Settings › WhatsApp, then enter the code there yourself.", profileLink: true });
    }
    expect(testErrorWords("REFRESH_UNAVAILABLE", 503)).toEqual({ text: "We couldn't reach Peakhour to renew your session, so the test was not sent. Try again.", profileLink: false });
    expect(testErrorWords("PHONE_OPTED_OUT", 409, false)).toEqual(testErrorWords("PHONE_OPTED_OUT", 409, true));
  });
});
