import { describe, expect, it } from "vitest";
import {
  CONSENT_STEP_WORDS,
  FUNNEL_ORDER,
  buttonRowWords,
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
  it("shows a rupee fee only for rupees, never a converted guess", () => {
    expect(testFeeLine("INR")).toContain("about ₹1");
    expect(testFeeLine("GBP")).not.toMatch(/₹|£|\$|about/);
    expect(testFeeLine("INR")).toContain("No Peaks are used");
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
  });
  it("the sample cart code is never a real one", () => {
    expect(sampleCartCode("Table Story")).toBe("TS-8K2Q");
    expect(sampleCartCode(null)).toBe("AB-8K2Q");
  });
});
