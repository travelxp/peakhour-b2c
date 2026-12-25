/** Review round 5 on b2c#1148 (2026-12-24): pure wording and step rules. */
import { describe, expect, it } from "vitest";
import { consentNotes, consentPillTone, consentNoteIsNeutral, CANT_TELL_LINE, dryRunBlockerWords, dryRunWords, notCountingWords, setupSteps, setupSummary, COUNTS_START_LINE, type DryRun, type Funnel } from "@/lib/carts-ac";

const NO_STORE = "Peakhour can't read this store's checkouts. Reconnect Shopify.";
type NC = NonNullable<Funnel["notCounting"]>;
// ★ EVERY code of `funnel.notCounting` (CONTRACT round 9): a code left out of this list is a code nobody tested.
const ALL: NC[] = ["stopped", "off", "no_template", "no_whatsapp", "unknown", "template_not_approved", "no_store_name", "no_store_connection", "no_plan", "plan_unknown"];

describe("every notCounting code has its own words", () => {
  it("none is empty, none is the generic fallback, null is empty", () => {
    expect(notCountingWords(null)).toBe("");
    for (const c of ALL) {
      const w = notCountingWords(c);
      expect(w, c).not.toBe("");
      if (c !== "unknown" && c !== "plan_unknown") expect(w, c).not.toMatch(/something is stopping/);
    }
  });
  it("exact words for the new and the old codes", () => {
    expect(notCountingWords("no_store_connection")).toBe(NO_STORE);
    expect(notCountingWords("off")).toBe(COUNTS_START_LINE);
    expect(notCountingWords("stopped")).toMatch(/stopped/);
    expect(notCountingWords("no_plan")).toMatch(/no active plan/);
    expect(notCountingWords("plan_unknown")).toMatch(/could not check/);
  });
  it("the dry-run blocker says the same sentence for the new code", () => {
    expect(dryRunBlockerWords("no_store_connection")).toContain(NO_STORE);
    for (const b of ["no_template", "no_whatsapp", "unknown", "template_not_approved", "no_store_name", "no_store_connection", "no_plan", "plan_unknown"] as const) {
      expect(dryRunBlockerWords(b), b).not.toBe("");
      expect(dryRunBlockerWords(b), b).not.toBe("Something is stopping reminders, so nothing will be sent.");
    }
  });
});

describe("dry run: KEY_UNREADABLE and firstTime null", () => {
  it("KEY_UNREADABLE is a DryRun answer with no checkouts", () => {
    const r: DryRun = { checkouts: null, error: "KEY_UNREADABLE" };
    expect(r.checkouts).toBeNull();
  });
  it("firstTime null shows no first-time label, either way", () => {
    expect(dryRunWords({ verdict: "no_consent", at: null, firstTime: null }, String).why).toBe("no WhatsApp consent");
    expect(dryRunWords({ verdict: "no_consent", at: null, firstTime: true }, String).why).toMatch(/first-time/);
    expect(dryRunWords({ verdict: "remind_at", at: null, firstTime: null }, String).why).toBe("");
    expect(dryRunWords({ verdict: "remind_at", at: null, firstTime: false }, String).why).toMatch(/earlier checkout/);
  });
});

describe("two-store cantTell", () => {
  const cant = { seen: false, lastAt: null, cantTell: true as const };
  const base = { ready: "ready", test: { lastAt: "x", status: "delivered", phoneMask: "m" } as never };
  it("leaves the consent step out of the counted steps, so the business can finish", () => {
    const steps = setupSteps({ ...base, shopifyOptIn: cant });
    expect(steps.map((s) => s.key)).toEqual(["whatsapp", "template", "test"]);
    expect(setupSummary(steps).complete).toBe(true);
  });
  it("a normal store still counts the consent step", () => {
    expect(setupSteps({ ...base, shopifyOptIn: { seen: false, lastAt: null } }).map((s) => s.key)).toContain("consent");
  });
  it("the note stays, and is neutral (not red)", () => {
    expect(consentNotes({ shopifyOptIn: cant })).toEqual([CANT_TELL_LINE]);
    expect(consentNoteIsNeutral(CANT_TELL_LINE)).toBe(true);
    expect(consentNoteIsNeutral("Shopify is not sharing WhatsApp consent with Peakhour yet")).toBe(false);
  });
});

describe("the consent pill's tone follows consentStepState", () => {
  it("done ok, todo high, unknown (null read or cantTell) med", () => {
    expect(consentPillTone({ seen: true, lastAt: null })).toBe("ok");
    expect(consentPillTone({ seen: false, lastAt: null })).toBe("high");
    expect(consentPillTone(null)).toBe("med");
    expect(consentPillTone({ seen: false, lastAt: null, cantTell: true })).toBe("med");
    expect(consentPillTone({ seen: true, lastAt: "x", cantTell: true })).toBe("med");
  });
});
