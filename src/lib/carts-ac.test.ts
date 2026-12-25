import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  CONSENT_STEP_WORDS,
  FUNNEL_ORDER,
  buttonRowWords,
  buttonHintWords,
  buttonHiddenWords,
  buttonWhatsappState,
  couldGetPrior,
  funnelWindowOf,
  couldGetReminder,
  funnelVsLabel,
  funnelWindowLine,
  isAbsentRead,
  stepNumber,
  buttonSavedLine,
  funnelDays,
  consentStepState,
  dryRunWords,
  funnelView,
  sampleCartCode,
  setupBannerSentence,
  setupRowWords,
  setupSteps,
  setupSummary,
  shopifyLinks,
  testErrorWords,
  testFeeLine,
  type Funnel,
} from "./carts-ac";

const funnel = (over: Partial<Funnel> = {}): Funnel => ({ windowDays: 28, abandoned: 1140, reminded: 386, orderedAfterReminder: 29, orderedWithoutReminder: 162, excluded: { not_opted_in: 402, no_phone: 151, opted_out: 14, over_cap: 11, held_quiet_hours: 9, too_old: 5 }, valueLeft: [], ...over });

describe("funnelView", () => {
  it("lists the bars in the drawn order, with only reasons that have a count", () => {
    const v = funnelView(funnel({ excluded: { too_old: 5, not_opted_in: 402, send_failed: 2, no_phone: 0 } }), true);
    expect(v.kind).toBe("rows");
    if (v.kind !== "rows") return;
    expect(v.rows.map((r) => r.label)).toEqual(["Reminded", "Ordered before a reminder", "No WhatsApp consent", "WhatsApp couldn't deliver", "Too late to remind"]);
    expect(v.total).toBe(1140);
  });
  it("gives the two failure reasons plain labels", () => {
    expect(FUNNEL_ORDER.find((f) => f.key === "consent_read_failed")?.label).toBe("Couldn't check WhatsApp consent");
    expect(FUNNEL_ORDER.find((f) => f.key === "send_failed")?.label).toBe("WhatsApp couldn't deliver");
  });
  it("hides the card for an older api (absent), says could-not-read for null, never draws zero bars", () => {
    expect(funnelView(undefined, true).kind).toBe("hidden");
    expect(funnelView(null, true).kind).toBe("unread");
    const none = funnelView(funnel({ reminded: 0, orderedWithoutReminder: 0, excluded: {} }), true);
    expect(none.kind === "rows" && none.rows).toEqual([]);
  });
  it("says counts start when reminders are on, instead of zeros, when reminders are off", () => {
    expect(funnelView(funnel(), false).kind).toBe("off");
    expect(funnelView(null, false).kind).toBe("off");
    expect(funnelView(undefined, false).kind).toBe("hidden");
  });
});

describe("setup steps", () => {
  it("step 3 is done only when Shopify consent was seen; false is todo; null is unknown, never done", () => {
    expect(consentStepState({ seen: true, lastAt: null })).toBe("done");
    expect(consentStepState({ seen: false, lastAt: null })).toBe("todo");
    expect(consentStepState(null)).toBe("unknown");
    expect(consentStepState(undefined)).toBeNull();
    expect(CONSENT_STEP_WORDS.todo).toBe("Not seen yet");
    expect(CONSENT_STEP_WORDS.unknown).toBe("Could not check");
  });
  it("leaves out the steps an older api cannot answer, and counts N of M over the rest", () => {
    const steps = setupSteps({ ready: "ready" });
    expect(steps.map((s) => s.key)).toEqual(["whatsapp", "template"]);
    expect(setupSummary(steps)).toEqual({ done: 2, total: 2, complete: true });
  });
  it("counts 3 of 4 the way the banner draws it", () => {
    const steps = setupSteps({ ready: "ready", shopifyOptIn: { seen: false, lastAt: null }, test: { lastAt: "2026-12-23T10:00:00Z", status: "read", phoneMask: "x" } });
    expect(setupSummary(steps)).toEqual({ done: 3, total: 4, complete: false });
    expect(setupBannerSentence(steps)).toMatch(/^Shopify has not sent us any shopper's WhatsApp consent yet/);
    expect(setupRowWords(steps)).toBe("Setup 3 of 4 done: WhatsApp consent at checkout not seen yet.");
  });
  it("a null opt-in read is not complete and says it could not be checked", () => {
    const steps = setupSteps({ ready: "ready", shopifyOptIn: null });
    expect(setupSummary(steps).complete).toBe(false);
    expect(setupBannerSentence(steps)).toMatch(/could not check/i);
    expect(setupRowWords(steps)).toContain("could not be checked");
  });
  it("a failed or missing test leaves step 4 open; an unreadable WhatsApp state is unknown, not 'not connected'", () => {
    expect(setupSteps({ ready: "ready", test: null }).find((s) => s.key === "test")?.state).toBe("todo");
    expect(setupSteps({ ready: "ready", test: { lastAt: "x", status: "failed", phoneMask: "m" } }).find((s) => s.key === "test")?.state).toBe("todo");
    expect(setupSteps({ ready: "unknown" }).map((s) => s.state)).toEqual(["unknown", "unknown"]);
    expect(setupSteps({ ready: "template_not_approved" }).map((s) => s.state)).toEqual(["done", "todo"]);
  });
});

describe("shopify links", () => {
  it("builds the admin links from the handle and gives none for null or a bad handle", () => {
    expect(shopifyLinks("table-story")).toEqual({ checkout: "https://admin.shopify.com/store/table-story/settings/checkout", embeds: "https://admin.shopify.com/store/table-story/themes/current/editor?context=apps" });
    expect(shopifyLinks(null)).toBeNull();
    expect(shopifyLinks(undefined)).toBeNull();
    expect(shopifyLinks("a/../b")).toBeNull();
  });
});

describe("test send words", () => {
  it("NO_PROFILE_PHONE links to the profile settings; the others do not", () => {
    expect(testErrorWords("NO_PROFILE_PHONE").profileLink).toBe(true);
    for (const c of ["NOT_READY", "STOPPED", "SEND_FAILED", undefined, "WHATEVER"]) expect(testErrorWords(c).profileLink).toBe(false);
  });
  it("the test line carries no amount: no ₹, £ or $ beside an action", () => {
    expect(testFeeLine()).toBe("A test is one marketing message, charged like any other.");
    expect(testFeeLine()).not.toMatch(/₹|£|\$|\d/);
  });
});

describe("dry run words", () => {
  const fmt = (iso: string) => `T(${iso})`;
  it("words each verdict as drawn", () => {
    expect(dryRunWords({ verdict: "remind_at", at: "A", firstTime: false }, fmt)).toEqual({ what: "Remind at T(A)", why: "agreed at an earlier checkout" });
    expect(dryRunWords({ verdict: "no_consent", at: null, firstTime: true }, fmt)).toEqual({ what: "No reminder", why: "first-time shopper, no WhatsApp consent" });
    expect(dryRunWords({ verdict: "quiet_hours", at: "B", firstTime: null }, fmt)).toEqual({ what: "Waits until T(B)", why: "quiet hours" });
    expect(dryRunWords({ verdict: "opted_out", at: null, firstTime: null }, fmt).what).toBe("Never");
    expect(dryRunWords({ verdict: "consent_read_failed", at: null, firstTime: null }, fmt).what).toBe("Could not check");
  });
  it("never invents a time when the api sent none", () => {
    expect(dryRunWords({ verdict: "remind_at", at: null, firstTime: null }, fmt).what).toBe("Will be reminded");
  });
});

describe("button words", () => {
  it("row words follow the switch", () => {
    const base = { whatsappReady: true, embedSeen: null, counts: null };
    expect(buttonRowWords({ ...base, enabled: true }).action).toBe("Change");
    expect(buttonRowWords({ ...base, enabled: false }).action).toBe("Set it up");
    expect(buttonRowWords({ ...base, enabled: null }).text).toBe("Couldn't read the cart button setting.");
  });
  it("the sample cart code is never a real one", () => {
    expect(sampleCartCode("Table Story")).toBe("TS-8K2Q");
    expect(sampleCartCode(null)).toBe("AB-8K2Q");
  });
});

describe("coordinator decisions 2026-12-23", () => {
  const fmt = (iso: string) => `T(${iso})`;
  const fmtDate = (iso: string) => `D(${iso})`;
  it("ordered names the order time and never invents a duration; opted_out names the STOP date", () => {
    expect(dryRunWords({ verdict: "ordered", at: "2026-12-23T10:20:00Z", leftAt: null, firstTime: null }, fmt, fmtDate).why).toBe("ordered T(2026-12-23T10:20:00Z)");
    expect(dryRunWords({ verdict: "ordered", at: "2026-12-23T13:00:00Z", leftAt: "2026-12-23T10:00:00Z", firstTime: null }, fmt, fmtDate).why).not.toMatch(/later|minute|hour|within/i);
    expect(dryRunWords({ verdict: "ordered", at: null, leftAt: null, firstTime: null }, fmt, fmtDate).why).toBe("ordered");
    expect(dryRunWords({ verdict: "opted_out", at: "S", firstTime: null }, fmt, fmtDate).why).toBe("shopper sent STOP on D(S)");
    expect(dryRunWords({ verdict: "opted_out", at: null, firstTime: null }, fmt, fmtDate).why).toBe("shopper sent STOP");
  });
  it("the funnel asks for the page's own days: the nearest of 7, 14, 30, 60, 90", () => {
    expect([7, 30, 28, 90, 14, 60, 45, 100, 3].map(funnelDays)).toEqual([7, 30, 30, 90, 14, 60, 30, 90, 7]);
  });
  it("the saved-carts line needs a count above zero", () => {
    const b = (counts: { saved: number } | null) => ({ enabled: true, whatsappReady: true, embedSeen: null, counts: counts && { ...counts, ordered: 0, newContacts: 0, windowDays: 28 } });
    expect(buttonSavedLine(b({ saved: 1 }))).toBe("Also 1 cart saved on WhatsApp with the button.");
    expect(buttonSavedLine(b({ saved: 0 }))).toBe("");
    expect(buttonSavedLine(b(null))).toBe("");
    expect(buttonSavedLine(undefined)).toBe("");
  });
});

describe("review round 1", () => {
  it("could-get-a-reminder = reminded + quiet hours + over cap + send failed + held by the cart button, nothing else", () => {
    const f = funnel({ reminded: 386, excluded: { held_quiet_hours: 9, over_cap: 11, send_failed: 3, covered_by_cart_button: 4, not_opted_in: 402, no_phone: 151, opted_out: 14, too_old: 5, consent_read_failed: 7 } });
    expect(couldGetReminder(f)).toBe(386 + 9 + 11 + 3 + 4);
    expect(couldGetReminder(funnel({ excluded: {}, reminded: 5 }))).toBe(5);
  });
  it("the cart-button hold has its own bar", () => {
    const v = funnelView(funnel({ excluded: { covered_by_cart_button: 4 } }), true);
    expect(v.kind === "rows" && v.rows.some((r) => r.key === "covered_by_cart_button")).toBe(true);
  });
  it("the funnel's window labels follow the funnel, never the page", () => {
    expect(funnelVsLabel(28)).toBe("vs the 28 days before");
    expect(funnelWindowLine({ windowDays: 30 }, 30)).toBe("");
    expect(funnelWindowLine({ windowDays: 30 }, 45)).toBe("Checkout counts: last 30 days");
    // an api without ?days answers no windowDays: that is 30
    expect(funnelWindowLine({}, 30)).toBe("");
    expect(funnelWindowLine({}, 7)).toBe("Checkout counts: last 30 days");
    expect(funnelWindowLine(null, 30)).toBe("");
    expect(funnelWindowLine(undefined, 30)).toBe("");
  });
  it("the button hint says On when it is on", () => {
    expect(buttonHintWords(true)).toBe("On, in the cart page and cart drawer.");
    expect(buttonHintWords(false)).toBe("Off until you turn it on.");
    expect(buttonHintWords(null)).toBe("Couldn't read the cart button setting.");
  });
  it("only the router's own Route not found is absent; every other failure is not", () => {
    const route = { status: 404, code: "NOT_FOUND", message: "Route not found" };
    expect(isAbsentRead(route)).toBe(true);
    // any OTHER 404 / NOT_FOUND is a real failure (a business or store that is not found)
    expect(isAbsentRead({ status: 404, code: "NOT_FOUND", message: "Business not found" })).toBe(false);
    expect(isAbsentRead({ status: 404 })).toBe(false);
    expect(isAbsentRead({ code: "NOT_FOUND" })).toBe(false);
    expect(isAbsentRead({ status: 500, code: "INTERNAL" })).toBe(false);
    expect(isAbsentRead(null)).toBe(false);
  });
  it("setup rows are numbered by their place in the steps", () => {
    const steps = setupSteps({ ready: "ready", test: null });
    expect(stepNumber(steps, "test")).toBe(3);
    expect(stepNumber(setupSteps({ ready: "ready", shopifyOptIn: null, test: null }), "test")).toBe(4);
    expect(stepNumber(steps, "consent")).toBeNull();
  });
});

import { readinessCopy } from "./wa-marketing";
describe("ready unknown", () => {
  it("is a failed read with its own wording and a retry, unlike no_whatsapp", () => {
    expect(readinessCopy("unknown", false)).toMatchObject({ heading: "We couldn't check WhatsApp", retry: true });
    expect(readinessCopy("no_whatsapp", false)?.retry).toBeUndefined();
  });
});

describe("funnel prior (coordinator round 2)", () => {
  const prior = { abandoned: 80, reminded: 30, orderedAfterReminder: 2, orderedWithoutReminder: 5, excluded: { held_quiet_hours: 4, over_cap: 1, send_failed: 0, covered_by_cart_button: 2, not_opted_in: 20 }, valueLeft: [] };
  it("the could-get change is computed from prior the same way as the current figure", () => {
    expect(couldGetPrior(prior)).toBe(30 + 4 + 1 + 0 + 2);
  });
  it("hidden while prior is absent, null, or has no breakdown to compute from", () => {
    expect(couldGetPrior(undefined)).toBeNull();
    expect(couldGetPrior(null)).toBeNull();
    expect(couldGetPrior({ abandoned: 80, reminded: 30 } as never)).toBeNull();
  });
  it("the funnel window is 30 when the api sends none", () => {
    expect(funnelWindowOf({})).toBe(30);
    expect(funnelWindowOf({ windowDays: 7 })).toBe(7);
  });
});

import { QueryClient } from "@tanstack/react-query";
import { invalidateWa, isDryRunKey } from "@/hooks/use-wa-marketing";
describe("saving settings does not refetch the dry run", () => {
  it("invalidates the status and the funnel but leaves cart-dry-run alone", async () => {
    const qc = new QueryClient();
    for (const k of ["overview", "funnel", "carts", "cart-dry-run"]) qc.setQueryData(["wa-marketing", k, "org", "biz"], { k });
    await invalidateWa(qc);
    const stale = (k: string) => qc.getQueryState(["wa-marketing", k, "org", "biz"])?.isInvalidated;
    expect(stale("overview")).toBe(true);
    expect(stale("funnel")).toBe(true);
    expect(stale("carts")).toBe(true);
    expect(stale("cart-dry-run")).toBe(false);
    expect(isDryRunKey(["wa-marketing", "cart-dry-run"])).toBe(true);
    expect(isDryRunKey(["wa-marketing", "overview"])).toBe(false);
  });
});

describe("cart button: whatsappReady null and a quiet number", () => {
  const base = { enabled: true as boolean | null, whatsappReady: true as boolean | null, embedSeen: null, counts: null };
  it("a quiet number says the button is hidden, in the row and on the page", () => {
    expect(buttonHiddenWords({ ...base, hiddenReason: "quiet_number" })).toBe("Your WhatsApp number is set to inbox-only, so the button is hidden.");
    expect(buttonHiddenWords({ ...base, hiddenReason: null })).toBe("");
    expect(buttonHiddenWords(base)).toBe(""); // absent = null
    expect(buttonRowWords({ ...base, hiddenReason: "quiet_number" }).text).toContain("inbox-only");
  });
  it("whatsappReady null is a failed read of WhatsApp: its own words, never 'not ready'", () => {
    expect(buttonWhatsappState({ ...base, whatsappReady: null })).toBe("unread");
    expect(buttonWhatsappState({ ...base, whatsappReady: false })).toBe("not_ready");
    expect(buttonWhatsappState({ ...base, whatsappReady: true })).toBe("ready");
    expect(buttonRowWords({ ...base, whatsappReady: null }).text).toContain("Couldn't check WhatsApp");
  });
});

import { dryRunNotice, testErrorWords as tew, TEST_UNKNOWN_LINE, buttonPointable, ASSISTANT_PAUSED_LINE, STEP3_ON_PATH, STEP3_PATH } from "@/lib/carts-ac";
import { invalidateAfterSave, changesDryRun, recheckDryRun } from "@/hooks/use-wa-marketing";

describe("review 2026-12-24 (Shopify app review findings)", () => {
  it("dry run notice: stopped wins, then reminders off; sending says nothing; absent fields say nothing", () => {
    expect(dryRunNotice({ remindersOn: false })).toBe("Reminders are off, so nothing will be sent.");
    expect(dryRunNotice({ remindersOn: true, stopped: true })).toContain("emergency stop");
    expect(dryRunNotice({ remindersOn: true, stopped: false })).toBe("");
    expect(dryRunNotice({})).toBe("");
  });
  it("a Remind at row is only 'Would remind at' when nothing will be sent", () => {
    const row = { verdict: "remind_at" as const, at: "2026-12-24T10:00:00Z", firstTime: null };
    expect(dryRunWords(row, (i) => i, (i) => i, true).what).toBe("Remind at 2026-12-24T10:00:00Z");
    expect(dryRunWords(row, (i) => i, (i) => i, false).what).toBe("Would remind at 2026-12-24T10:00:00Z");
  });
  it("not_due with a reminder already sent reads Already reminded", () => {
    expect(dryRunWords({ verdict: "not_due", at: null, firstTime: null, reminded: true }, (i) => i).what).toBe("Already reminded");
    expect(dryRunWords({ verdict: "not_due", at: null, firstTime: null, reminded: false }, (i) => i).what).toBe("Not due yet");
  });
  it("test errors: OWNER_ONLY has its own sentence; an unknown code (a 5xx) is outcome-unknown and never says nothing was sent", () => {
    expect(tew("OWNER_ONLY").text).toBe("Only the store owner can send a test.");
    for (const c of [undefined, "INTERNAL", "WHATEVER"]) {
      expect(tew(c, 503).text).toBe(TEST_UNKNOWN_LINE);
      expect(tew(c, 503).text).not.toMatch(/nothing was (sent|charged)/i);
    }
  });
  it("SEND_FAILED says the contract's words (may have reached WhatsApp, so never 'refused'; coordinator 2026-12-25); an unknown code on a 5xx still says unknown", () => {
    expect(tew("SEND_FAILED", 502).text).toBe("We couldn't confirm that the test was sent. Check your phone before you try again.");
    expect(tew("SOMETHING_NEW", 502).text).toBe(TEST_UNKNOWN_LINE);
  });
  it("testErrorWords uses the status: a 4xx means not sent (401, 403, 404 each their own line); a 5xx or no status is unknown", () => {
    expect(tew(undefined, 401).text).toMatch(/session has ended.*Nothing was sent/);
    expect(tew(undefined, 403).text).toMatch(/permission.*Nothing was sent/);
    expect(tew(undefined, 404).text).toMatch(/couldn't find.*Nothing was sent/);
    expect(tew("WEIRD", 422).text).toBe("The test was not sent. Try again.");
    expect(tew(undefined, 500).text).toBe(TEST_UNKNOWN_LINE);
    expect(tew(undefined, 502).text).toBe(TEST_UNKNOWN_LINE);
    expect(tew(undefined, undefined).text).toBe(TEST_UNKNOWN_LINE);
  });
  it("with reminders off or stopped, every verdict that promises a send reads as 'would'", () => {
    const f = (i: string) => i;
    const at = "2026-12-24T10:00:00Z";
    expect(dryRunWords({ verdict: "quiet_hours", at, firstTime: null }, f, f, true).what).toBe("Waits until " + at);
    expect(dryRunWords({ verdict: "quiet_hours", at, firstTime: null }, f, f, false).what).toBe("Would wait until " + at);
    expect(dryRunWords({ verdict: "not_due", at, firstTime: null, reminded: false }, f, f, false).why).toBe("first reminder would be at " + at);
    expect(dryRunWords({ verdict: "not_due", at, firstTime: null, reminded: false }, f, f, true).why).toBe("first reminder at " + at);
    // no other verdict promises a send, so none reads differently
    for (const v of ["no_consent", "no_phone", "opted_out", "ordered", "over_cap", "too_old", "consent_read_failed"] as const) {
      expect(dryRunWords({ verdict: v, at: null, firstTime: null }, f, f, false)).toEqual(dryRunWords({ verdict: v, at: null, firstTime: null }, f, f, true));
    }
  });
  it("the cart button is pointed at only when WhatsApp is ready and the api is not hiding it", () => {
    const b = { enabled: true, whatsappReady: true, embedSeen: null, counts: null };
    expect(buttonPointable(b)).toBe(true);
    expect(buttonPointable({ ...b, whatsappReady: false })).toBe(false);
    expect(buttonPointable({ ...b, whatsappReady: null })).toBe(false);
    expect(buttonPointable({ ...b, hiddenReason: "quiet_number" })).toBe(false);
    expect(buttonPointable({ ...b, hiddenReason: "assistant_paused" })).toBe(false);
    expect(buttonPointable(undefined)).toBe(false);
  });
  it("an assistant that is paused hides the button, in words", () => {
    const b = { enabled: true, whatsappReady: false, embedSeen: null, counts: null, hiddenReason: "assistant_paused" as const };
    expect(buttonHiddenWords(b)).toBe("Your assistant is paused, so the button is hidden.");
    expect(ASSISTANT_PAUSED_LINE).toBe(buttonHiddenWords(b));
    expect(buttonRowWords(b).text).toBe(ASSISTANT_PAUSED_LINE);
  });
  it("step 3: turning WhatsApp on (Checkout only) comes before choosing regions", () => {
    expect(STEP3_ON_PATH).toContain("Checkout only");
    expect(STEP3_ON_PATH.join(" › ")).toBe("Shopify admin › Settings › Checkout › Marketing opt-in › WhatsApp › Checkout only › Save");
    expect(STEP3_PATH).toContain("Regions you choose");
    expect(STEP3_PATH).not.toContain("Checkout only");
  });
});

import { dryRunBlockerWords } from "@/lib/carts-ac";
describe("dry run: send_failed, blocker, unknown verdicts", () => {
  const f = (i: string) => i;
  it("send_failed reads as not delivered", () => {
    expect(dryRunWords({ verdict: "send_failed", at: null, firstTime: null }, f)).toEqual({ what: "Not delivered", why: "WhatsApp couldn't deliver it" });
  });
  it("a verdict this screen does not know never throws", () => {
    expect(dryRunWords({ verdict: "brand_new" as never, at: null, firstTime: null }, f).what).toBe("Not checked");
  });
  it("each contract blocker code has its words; unknown and plan_unknown say could-not-check; a code we do not know still shows a notice", () => {
    expect(dryRunNotice({ blocker: "no_whatsapp", remindersOn: true })).toBe("Reminders can't go yet: WhatsApp is not connected, so nothing will be sent.");
    expect(dryRunNotice({ blocker: "no_template" })).toContain("not approved yet");
    expect(dryRunNotice({ blocker: "template_not_approved" })).toContain("not approved yet");
    expect(dryRunNotice({ blocker: "no_store_name" })).toContain("no name yet");
    expect(dryRunNotice({ blocker: "no_plan" })).toContain("no active plan");
    for (const c of ["unknown", "plan_unknown"]) expect(dryRunNotice({ blocker: c })).toContain("could not check");
    expect(dryRunNotice({ blocker: "brand_new_code" })).toBe("Something is stopping reminders, so nothing will be sent.");
  });
  it("the emergency stop wins over a blocker; absent or null blocker says nothing", () => {
    expect(dryRunNotice({ blocker: "no_whatsapp", stopped: true })).toContain("emergency stop");
    expect(dryRunNotice({ blocker: null, remindersOn: true })).toBe("");
    expect(dryRunNotice({ remindersOn: true })).toBe("");
    expect(dryRunNotice({ blocker: "no_plan", remindersOn: false })).toContain("no active plan");
  });
});

import { notCountingWords, TEST_MAYBE_LINE } from "@/lib/carts-ac";
describe("funnel.notCounting and the recorded failed test", () => {
  it("says why counting has not started; counting says nothing", () => {
    expect(notCountingWords(null)).toBe("");
    expect(notCountingWords(undefined)).toBe("");
    expect(notCountingWords("stopped")).toBe("Not counting: sending is stopped, so new checkouts are not being counted.");
    expect(notCountingWords("no_whatsapp")).toBe("Not counting: WhatsApp is not connected.");
    expect(notCountingWords("template_not_approved")).toContain("not approved yet");
    expect(notCountingWords("no_store_name")).toContain("Add your business name");
    expect(notCountingWords("no_plan")).toContain("no active plan");
    expect(notCountingWords("plan_unknown")).toContain("could not check");
    expect(notCountingWords("from_the_future")).toBe("Not counting: something is stopping reminders.");
  });
  it("a recorded failed test is a definite refusal: not delivered, never 'check your phone' (review 2026-12-25)", () => {
    expect(TEST_MAYBE_LINE).toBe("WhatsApp couldn't deliver the last test.");
    expect(TEST_MAYBE_LINE).not.toMatch(/nothing was|phone|may not/i);
  });
  it("REFRESH_UNAVAILABLE and CONFIG_ERROR mean nothing was sent, by code, before the status fallback", () => {
    expect(tew("REFRESH_UNAVAILABLE", 503).text).toMatch(/not sent/);
    expect(tew("CONFIG_ERROR", 0).text).toMatch(/not sent/);
    expect(tew("CONFIG_ERROR", undefined).text).not.toBe(TEST_UNKNOWN_LINE);
  });
});

import { consentNotes, CANT_TELL_LINE, consentPillWords, isThisTest, testPollNext as pollNext, TEST_POLL_FOR_MS, COUNTS_START_LINE } from "@/lib/carts-ac";
describe("review 2026-12-24 round 4", () => {
  it("too_old is labelled Too late to remind, never about reminders being off", () => {
    const row = FUNNEL_ORDER.find((r) => r.key === "too_old");
    expect(row?.label).toBe("Too late to remind");
  });
  it("two-store cantTell is never done or not-seen, and has its own pill and note", () => {
    expect(consentStepState({ seen: false, lastAt: null, cantTell: true })).toBe("unknown");
    expect(consentPillWords({ seen: false, lastAt: null, cantTell: true })).toBe("Can't tell for this store");
    expect(consentNotes({ shopifyOptIn: { seen: false, lastAt: null, cantTell: true } })).toEqual([CANT_TELL_LINE]);
  });
  it("the consent notes stay for refused, no_access and cantTell and are empty for ok, unknown and null", () => {
    expect(consentNotes({ shopifyConsentField: "refused" })).toHaveLength(1);
    expect(consentNotes({ shopifyConsentField: "no_access" })).toHaveLength(1);
    expect(consentNotes({ shopifyConsentField: "refused", shopifyOptIn: { seen: true, lastAt: null, cantTell: true } })).toHaveLength(2);
    for (const f of ["ok", "unknown", null, undefined] as const) expect(consentNotes({ shopifyConsentField: f })).toEqual([]);
  });
});

describe("funnel notCounting off, and polling a test send", () => {
  it("off says counts start when reminders are on", () => {
    expect(notCountingWords("off")).toBe(COUNTS_START_LINE);
    expect(COUNTS_START_LINE).toBe("Counts start when reminders are on.");
  });
  const t = (lastAt: string, status: "sent" | "delivered" | "read" | "failed") => ({ lastAt, status, phoneMask: "•••1" });
  const sentAt = "2026-12-24T10:00:00.000Z";
  it("an older test is never taken for the new one", () => {
    expect(isThisTest(t("2026-12-24T09:00:00.000Z", "delivered"), sentAt)).toBe(false);
    expect(isThisTest(t(sentAt, "sent"), sentAt)).toBe(true);
    expect(isThisTest(null, sentAt)).toBe(false);
    expect(isThisTest(undefined, sentAt)).toBe(false);
  });
  it("polls while the new test is sent or not found, stops once it settles or after 2 minutes, waits while hidden", () => {
    const base = { sentAt, startedAt: 0, now: 10_000, hidden: false };
    expect(pollNext({ ...base, test: undefined })).toBe("refetch");
    expect(pollNext({ ...base, test: t("2026-12-24T09:00:00.000Z", "delivered") })).toBe("refetch");
    expect(pollNext({ ...base, test: t(sentAt, "sent") })).toBe("refetch");
    expect(pollNext({ ...base, test: t(sentAt, "delivered") })).toBe("stop");
    expect(pollNext({ ...base, test: t(sentAt, "failed") })).toBe("stop");
    expect(pollNext({ ...base, test: t(sentAt, "sent"), hidden: true })).toBe("wait");
    expect(pollNext({ ...base, test: t(sentAt, "sent"), now: TEST_POLL_FOR_MS })).toBe("stop");
  });
});

import { QueryObserver } from "@tanstack/react-query";
describe("a settings save refetches the dry run for any cart reminder or message limit change, not for broadcasts or the cart button (review 2026-12-25)", () => {
  const cases: Array<[string, Parameters<typeof invalidateAfterSave>[1], boolean]> = [
    ["reminders switched on or off", { cartRecovery: { enabled: false } }, true],
    ["the hours", { cartRecovery: { sendWindow: { startHour: 9, endHour: 21 } } }, true],
    ["the hours taken off", { cartRecovery: { sendWindow: null } }, true],
    ["the message limit", { frequencyCap: { max: 3 } }, true],
    ["the delay (dueStep reads it)", { cartRecovery: { delayMinutes: 90 } }, true],
    ["the second reminder (dueStep reads it)", { cartRecovery: { secondReminder: false } }, true],
    ["broadcasts", { broadcasts: { enabled: true } }, false],
    ["the cart button", { cartButton: { enabled: true } }, false],
  ];
  for (const [name, patch, refetches] of cases) {
    it(`${name}: ${refetches ? "refetches" : "does not refetch"}`, async () => {
      const qc = new QueryClient();
      let reads = 0;
      const unsub = new QueryObserver(qc, { queryKey: ["wa-marketing", "cart-dry-run", "o"], queryFn: async () => ++reads, staleTime: Infinity }).subscribe(() => {});
      await new Promise((r) => setTimeout(r, 10));
      expect(reads).toBe(1);
      invalidateAfterSave(qc, patch);
      await new Promise((r) => setTimeout(r, 10));
      expect(reads).toBe(refetches ? 2 : 1);
      expect(changesDryRun(patch)).toBe(refetches);
      unsub();
    });
  }
});

describe("Check again on Set up also reads the dry run again (review 2026-12-25)", () => {
  it("recheckDryRun refetches an active dry run", async () => {
    const qc = new QueryClient();
    let reads = 0;
    const unsub = new QueryObserver(qc, { queryKey: ["wa-marketing", "cart-dry-run", "o"], queryFn: async () => ++reads, staleTime: Infinity }).subscribe(() => {});
    await new Promise((r) => setTimeout(r, 10));
    void recheckDryRun(qc);
    await new Promise((r) => setTimeout(r, 10));
    expect(reads).toBe(2);
    unsub();
  });
  it("the Set up page's Check again calls it", () => {
    const src = readFileSync("src/components/commerce/carts-setup.tsx", "utf8");
    expect(src).toMatch(/onRecheck=\{[^}]*recheckDryRun\(/);
  });
});
