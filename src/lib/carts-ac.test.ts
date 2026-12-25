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
    expect(v.rows.map((r) => r.label)).toEqual(["Reminded", "Ordered before a reminder", "No WhatsApp consent", "WhatsApp couldn't deliver", "Too late: reminders were off"]);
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
  it("ordered shows when it was ordered and never an invented duration (the api's leftAt is null for a completed checkout, contract round 7); opted_out names the STOP date", () => {
    expect(dryRunWords({ verdict: "ordered", at: "2026-12-23T10:20:00Z", leftAt: "2026-12-23T10:00:00Z", firstTime: null }, fmt, fmtDate).why).toBe("ordered T(2026-12-23T10:20:00Z)");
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
import { invalidateWa, isDryRunKey, invalidateAfterSave, changesDryRun, recheckDryRun } from "@/hooks/use-wa-marketing";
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
