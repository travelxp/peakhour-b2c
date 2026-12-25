/**
 * MERGE BEFORE api#2755 (2026-12-25). The Console on master crashed on `send_failed` (no case, so `w.what` threw), ignored `blocker`, and wrote an unconfirmed test as "Nothing was charged".
 * Every case is run against BOTH api shapes: today's (none of the new values) and the new one.
 */
import { describe, expect, it } from "vitest";
import { dryRunWords, dryRunNotice, dryRunBlockerWords, isUnreadCode, type DryRun, type DryVerdict } from "@/lib/carts-ac";

const fmt = (iso: string) => `T(${iso})`;
// every verdict the api can send (peakhour-api-ac-test cart-dry-run.ts DryRunVerdict) plus the client-only "off"
const VERDICTS: DryVerdict[] = ["remind_at", "no_consent", "no_phone", "opted_out", "quiet_hours", "over_cap", "too_old", "ordered", "not_due", "consent_read_failed", "send_failed", "off"];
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
