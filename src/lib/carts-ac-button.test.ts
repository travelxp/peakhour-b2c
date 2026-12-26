/**
 * MERGE BEFORE api#2747 (2026-12-25): what the api's cartButton status can hold (saved-cart.ts readCartButtonStatus) against what the Console draws.
 * enabled: boolean | null; whatsappReady: boolean | null; notReadyReason: string | null; hiddenReason: "quiet_number" | "assistant_paused" | null.
 */
import { describe, expect, it } from "vitest";
import {
  ASSISTANT_PAUSED_LINE,
  FUNNEL_ORDER,
  QUIET_NUMBER_LINE,
  TEST_POLL_FOR_MS,
  buttonHiddenWords,
  buttonNotReadyWords,
  buttonPointable,
  buttonRowWords,
  dryRunWords,
  type DryVerdict,
  isThisTest,
  testPollNext as pollNext,
  type CartButtonStatus,
} from "@/lib/carts-ac";

const SHARED = "This WhatsApp number is shared with another business, so shoppers' messages cannot be matched to this store";
const base: CartButtonStatus = { enabled: true, whatsappReady: true, embedSeen: null, counts: null };

describe("every value the api's cartButton status holds", () => {
  it("hiddenReason: both reasons have the Console's own words; null and absent say nothing", () => {
    expect(buttonHiddenWords({ ...base, whatsappReady: false, hiddenReason: "quiet_number" })).toBe(QUIET_NUMBER_LINE);
    expect(buttonHiddenWords({ ...base, whatsappReady: false, hiddenReason: "assistant_paused" })).toBe(ASSISTANT_PAUSED_LINE);
    expect(ASSISTANT_PAUSED_LINE).toBe("Your assistant is paused, so the button is hidden.");
    expect(buttonHiddenWords({ ...base, hiddenReason: null })).toBe("");
    expect(buttonHiddenWords(base)).toBe("");
  });
  it("hiddenReason null while WhatsApp is not ready: the button is still hidden, and it says so (never 'On, in the cart page')", () => {
    const notConnected = { ...base, whatsappReady: false as const, notReadyReason: null, hiddenReason: null };
    expect(buttonNotReadyWords(notConnected)).toBe("WhatsApp is not connected, so the button is hidden. Connect or reconnect WhatsApp.");
    expect(buttonRowWords(notConnected).text).toBe(buttonNotReadyWords(notConnected));
    expect(buttonNotReadyWords({ ...notConnected, notReadyReason: undefined })).toContain("not connected");
  });
  it("notReadyReason with a long sentence (a shared number) is the api's sentence, not 'not connected'", () => {
    const shared = { ...base, whatsappReady: false as const, notReadyReason: SHARED, hiddenReason: null };
    expect(buttonNotReadyWords(shared)).toBe(`${SHARED}. The button is hidden.`);
    expect(buttonNotReadyWords(shared)).not.toContain("not connected");
    expect(buttonRowWords(shared).text).toBe(buttonNotReadyWords(shared));
    expect(buttonNotReadyWords({ ...shared, notReadyReason: `${SHARED}.  ` })).toBe(`${SHARED}. The button is hidden.`);
  });
  it("the Console's words win over notReadyReason for the two reasons it names (the api sends both)", () => {
    for (const [hiddenReason, notReadyReason] of [["quiet_number", "Your WhatsApp number is set to inbox-only"], ["assistant_paused", "Your assistant is paused"]] as const) {
      const b = { ...base, whatsappReady: false as const, hiddenReason, notReadyReason };
      expect(buttonNotReadyWords(b)).toBe("");
      expect(buttonRowWords(b).text).toBe(buttonHiddenWords(b));
    }
  });
  it("whatsappReady null is 'couldn't check', never not ready; true says nothing", () => {
    expect(buttonNotReadyWords({ ...base, whatsappReady: null, notReadyReason: null })).toBe("");
    expect(buttonRowWords({ ...base, whatsappReady: null }).text).toBe("Couldn't check WhatsApp.");
    expect(buttonNotReadyWords(base)).toBe("");
  });
  it("enabled null is 'couldn't read the setting', never off; on and off keep their words when WhatsApp is ready", () => {
    expect(buttonRowWords({ ...base, enabled: null }).text).toBe("Couldn't read the cart button setting.");
    expect(buttonRowWords(base).text).toBe("On, in the cart page and cart drawer.");
    expect(buttonRowWords({ ...base, enabled: false }).text).toBe("Off until you turn it on.");
  });
  it("lines point at the button only when it can work", () => {
    expect(buttonPointable(base)).toBe(true);
    expect(buttonPointable({ ...base, whatsappReady: false })).toBe(false);
    expect(buttonPointable({ ...base, whatsappReady: null })).toBe(false);
    expect(buttonPointable({ ...base, hiddenReason: "quiet_number" })).toBe(false);
    expect(buttonPointable({ ...base, hiddenReason: "assistant_paused" })).toBe(false);
    expect(buttonPointable(undefined)).toBe(false);
  });
  it("too_old is labelled Too late to remind, never about reminders being off", () => {
    expect(FUNNEL_ORDER.find((r) => r.key === "too_old")?.label).toBe("Too late to remind");
  });
});

describe("the dry run verdict covered_by_cart_button (api#2747)", () => {
  const fmt = (iso: string) => `T(${iso})`;
  it("says it in the funnel's own words, as a held reminder, never 'Not checked'", () => {
    const w = dryRunWords({ verdict: "covered_by_cart_button" as DryVerdict, at: null, firstTime: null }, fmt);
    const label = FUNNEL_ORDER.find((r) => r.key === "covered_by_cart_button")!.label;
    expect(w.what).toBe("No reminder");
    expect(w.why).toBe(label.charAt(0).toLowerCase() + label.slice(1));
    expect(w.why).toBe("already sent the cart by the button");
    expect(w.what).not.toBe("Not checked");
  });
});

describe("polling a test send", () => {
  const t = (lastAt: string, status: "sent" | "delivered" | "read" | "failed") => ({ lastAt, status, phoneMask: "•••1" });
  const sentAt = "2026-12-24T10:00:00.000Z";
  it("an older test is never taken for the new one", () => {
    expect(isThisTest(t("2026-12-24T09:00:00.000Z", "delivered"), sentAt)).toBe(false);
    expect(isThisTest(t(sentAt, "sent"), sentAt)).toBe(true);
    expect(isThisTest(null, sentAt)).toBe(false);
    expect(isThisTest(undefined, sentAt)).toBe(false);
  });
  it("polls while the new test is sent or not found, stops once it settles or after 2 minutes, waits while hidden", () => {
    const b = { sentAt, startedAt: 0, now: 10_000, hidden: false };
    expect(pollNext({ ...b, test: undefined })).toBe("refetch");
    expect(pollNext({ ...b, test: t("2026-12-24T09:00:00.000Z", "delivered") })).toBe("refetch");
    expect(pollNext({ ...b, test: t(sentAt, "sent") })).toBe("refetch");
    expect(pollNext({ ...b, test: t(sentAt, "delivered") })).toBe("stop");
    expect(pollNext({ ...b, test: t(sentAt, "failed") })).toBe("stop");
    expect(pollNext({ ...b, test: t(sentAt, "sent"), hidden: true })).toBe("wait");
    expect(pollNext({ ...b, test: t(sentAt, "sent"), now: TEST_POLL_FOR_MS })).toBe("stop");
  });
});
