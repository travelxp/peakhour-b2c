import { describe, it, expect } from "vitest";
import {
  cartHoursOf,
  hourWords,
  quietHoursWords,
  readRateWords,
  feesLine,
  reminderLabel,
  reminderShort,
  nowWords,
  whenWord,
  safeZone,
  AUDIENCE_OPTIONS,
  BROADCAST_INTRO,
  CART_INTRO,
  FEES_NOTE,
  feeCell,
  countOrDash,
  NOT_UNDOABLE,
  audienceSentence,
  audienceChipLabel,
  leftOutLine,
  previewLeftOutLine,
  confirmSentence,
  moneyMinor,
  notSentLine,
  readinessCopy,
  resultsLine,
  winBackPatch,
  type BroadcastCounts,
  type WaSettings,
} from "./wa-marketing";

const counts = (over: Partial<BroadcastCounts> = {}): BroadcastCounts => ({ queued: 0, sent: 0, delivered: 0, read: 0, replied: 0, failed: 0, skipped: 0, attributedOrders: 0, attributedMinor: 0, ...over });

describe("readinessCopy says what is in the way", () => {
  it("nothing when ready; the emergency stop outranks everything", () => {
    expect(readinessCopy("ready", false)).toBeNull();
    expect(readinessCopy("template_not_approved", true)?.heading).toBe("Your emergency stop is on");
  });
  it("Meta's approval is waiting, not failing", () => {
    const r = readinessCopy("template_not_approved", false)!;
    expect(r.tone).toBe("info");
    expect(r.body).toMatch(/nothing goes out, even if you switch this on/);
  });
  it("WhatsApp and set-up states", () => {
    expect(readinessCopy("no_whatsapp", false)?.heading).toBe("Connect WhatsApp first");
    expect(readinessCopy("no_template", false)?.heading).toBe("Cart reminders are not available for your store yet");
  });
});

describe("the sentences", () => {
  it("name each audience", () => {
    expect(audienceSentence({ kind: "purchased_recent", days: 30 })).toBe("Bought in the last 30 days");
    expect(audienceSentence({ kind: "bought_product", sourceProductId: "1" }, "Linen shirt")).toBe("Bought Linen shirt");
    expect(AUDIENCE_OPTIONS.map((o) => o.kind)).toEqual(["all_opted_in", "purchased_recent", "bought_product", "cod_buyers", "never_purchased", "lapsed_buyers", "not_bought_product", "bought_collection"]);
    expect(audienceSentence({ kind: "bought_collection", collectionId: "5" }, undefined, "Winter sale")).toBe("Bought from Winter sale");
    expect(audienceSentence({ kind: "bought_collection", collectionId: "5" })).toBe("Bought from a collection you chose");
    // the five audiences, in the words the design draws
    expect(AUDIENCE_OPTIONS.map((o) => o.label)).toEqual(["Everyone who agreed", "Bought in the last N days", "Bought a product", "Paid cash on delivery", "Never bought", "Bought before, not in N days", "Never bought a product", "Bought from a collection"]);
  });
  it("puts the chosen days into the chip, and nothing odd when the box is empty or not a number", () => {
    const o = AUDIENCE_OPTIONS[1]!;
    expect(audienceChipLabel(o, "180")).toBe("Bought in the last 180 days");
    expect(audienceChipLabel(o, "")).toBe("Bought in the last N days");
    expect(audienceChipLabel(o, "1e3")).toBe("Bought in the last N days");
    expect(audienceChipLabel(o, "0")).toBe("Bought in the last N days");
    expect(audienceChipLabel(o, "366")).toBe("Bought in the last N days");
    expect(audienceChipLabel(o, "365")).toBe("Bought in the last 365 days");
    expect(audienceChipLabel(o, 7)).toBe("Bought in the last 7 days");
    expect(audienceChipLabel(AUDIENCE_OPTIONS[0]!, "180")).toBe("Everyone who agreed");
  });
  it("says how many said no, and says nothing when the api did not say or nobody did", () => {
    expect(leftOutLine(86)).toBe("86 shoppers who said no to offers are left out.");
    expect(leftOutLine(1)).toBe("1 shopper who said no to offers is left out.");
    expect(leftOutLine(0)).toBe("");
    expect(leftOutLine(undefined)).toBe("");
    expect(leftOutLine(null)).toBe("");
  });
  it("hides the left-out line when the api flags the group as refused for its size, and keeps it otherwise", () => {
    expect(previewLeftOutLine({ leftOut: 86, tooLarge: true })).toBe("");
    expect(previewLeftOutLine({ leftOut: 86, tooLarge: false })).toBe("86 shoppers who said no to offers are left out.");
    expect(previewLeftOutLine({ leftOut: 86 })).toContain("86 shoppers");
    // the words of a problem never decide it
    expect(previewLeftOutLine({ leftOut: 86, tooLarge: false, problems: ["Choose a smaller group."] } as never)).toContain("86 shoppers");
  });
  it("the confirmation states how many, when, the estimate and that it cannot be undone", () => {
    const s = confirmSentence(120, "About 95 rupees. This is an estimate, billed by Meta to you directly. Peakhour adds nothing.", null);
    expect(s).toMatch(/send a WhatsApp message to 120 shoppers, starting now/);
    expect(s).toMatch(/estimate, billed by Meta/);
    expect(s).toContain(NOT_UNDOABLE);
    expect(confirmSentence(1, "x", null)).toMatch(/to 1 shopper,/);
  });
  it("the copy states the owner's rules", () => {
    expect(CART_INTRO).toMatch(/never messaged/);
    expect(CART_INTRO).toMatch(/reply STOP/);
    expect(FEES_NOTE).toBe("Meta bills its WhatsApp fees to you directly. Peakhour adds no markup.");
    expect(BROADCAST_INTRO).toMatch(/estimate of Meta's cost before anything is sent/);
    expect(NOT_UNDOABLE).toBe("Once a promo starts sending it cannot be cancelled or undone.");
  });
});

describe("results", () => {
  it("each figure beside its share of messages sent, and no division by zero", () => {
    expect(resultsLine(counts({ sent: 200, delivered: 190, read: 100, replied: 10, attributedOrders: 4 }))).toEqual([
      { label: "Sent", value: "200" },
      { label: "Delivered", value: "190 (95%)" },
      { label: "Read", value: "100 (50%)" },
      { label: "Replied", value: "10 (5%)" },
      { label: "Opted out", value: "—" },
      { label: "Orders within 7 days", value: "4" },
    ]);
    expect(resultsLine(counts())[1]!.value).toBe("0 (0%)");
  });
  it("shows the opted-out count, a dash when the api does not send it (never a false 0), and the fee as an estimate", () => {
    expect(resultsLine(counts({ sent: 10, optedOut: 3 })).find((r) => r.label === "Opted out")!.value).toBe("3");
    expect(resultsLine(counts({ sent: 10, optedOut: 0 })).find((r) => r.label === "Opted out")!.value).toBe("0");
    expect(resultsLine(counts({ sent: 10, optedOut: null })).find((r) => r.label === "Opted out")!.value).toBe("—");
    expect(countOrDash(undefined)).toBe("—");
    expect(countOrDash(1234, (n) => `#${n}`)).toBe("#1234");
    expect(resultsLine(counts({ sent: 1500 }), (n) => `<${n}>`)[0]!.value).toBe("<1500>");
    const fmt = (m: number, c: string) => `${c} ${m / 100}`;
    expect(feeCell({ feeEstimate: { currency: "INR", minor: 632, billable: 8 }, estimate: null }, fmt)).toBe("about INR 6.32 so far");
    // an api that has not deployed yet sends no feeEstimate: fall back to the whole-audience estimate
    expect(feeCell({ estimate: { currency: "INR", totalMinor: 790 } }, fmt)).toBe("about INR 7.9 for the whole audience");
    expect(feeCell({ feeEstimate: null, estimate: null }, fmt)).toBe("?");
  });
  it("says why some were not sent", () => {
    expect(notSentLine(counts())).toBe("");
    expect(notSentLine(counts({ skipped: 2, failed: 1, queued: 3 }))).toBe("2 skipped (they opted out since, hit your message limit, or were removed); 1 could not be sent; 3 still waiting");
  });
  it("formats money at the currency's own precision", () => {
    expect(moneyMinor(149900, "INR")).toContain("1,499.00");
    expect(moneyMinor(1500, "JPY")).toContain("1,500");
    expect(moneyMinor(1500, "JPY")).not.toContain(".");
  });
});

describe("winBackPatch sends only what changed", () => {
  const current: WaSettings = { cartRecovery: { enabled: false, delayMinutes: 60, secondReminder: false, sendWindow: { startHour: 9, endHour: 21 }, secondOfferCampaignId: null, enabledAt: null }, broadcasts: { enabled: true }, frequencyCap: { max: 1, perDays: 3 } };
  const same = { enabled: false, delayMinutes: 60, secondReminder: false, max: "1", perDays: "3", hours: { startHour: 9, endHour: 21 }, offerId: "" };
  it("one changed field is one leaf; the rest is left to whoever else edited it", () => {
    expect(winBackPatch(current, { ...same, enabled: true })).toEqual({ ok: true, patch: { cartRecovery: { enabled: true } } });
    expect(winBackPatch(current, { ...same, max: "2", delayMinutes: 120 })).toEqual({ ok: true, patch: { cartRecovery: { delayMinutes: 120 }, frequencyCap: { max: 2 } } });
  });
  it("nothing changed is said, not sent", () => {
    expect(winBackPatch(current, same)).toEqual({ ok: false, error: "Nothing has changed, so nothing was saved." });
  });
  it("a bad limit names the fix and that nothing was changed", () => {
    expect(winBackPatch(current, { ...same, max: "11" })).toEqual({ ok: false, error: "Send each shopper between 1 and 10 messages in the period. Nothing was changed." });
    expect(winBackPatch(current, { ...same, perDays: "0" })).toMatchObject({ ok: false });
    expect(winBackPatch(current, { ...same, max: "1.5" })).toMatchObject({ ok: false });
  });
  it("hours and the offer are leaves too; a window under 2 hours is refused", () => {
    expect(winBackPatch(current, { ...same, hours: { startHour: 9, endHour: 22 } })).toEqual({ ok: true, patch: { cartRecovery: { sendWindow: { startHour: 9, endHour: 22 } } } });
    expect(winBackPatch(current, { ...same, offerId: "abc" })).toEqual({ ok: true, patch: { cartRecovery: { secondOfferCampaignId: "abc" } } });
    expect(winBackPatch({ ...current, cartRecovery: { ...current.cartRecovery, secondOfferCampaignId: "abc" } }, same)).toEqual({ ok: true, patch: { cartRecovery: { secondOfferCampaignId: null } } });
    expect(winBackPatch(current, { ...same, hours: { startHour: 12, endHour: 13 } })).toMatchObject({ ok: false });
  });
  it("taking quiet hours off sends sendWindow null; a store with none saved sends nothing", () => {
    expect(winBackPatch(current, { ...same, hours: null })).toEqual({ ok: true, patch: { cartRecovery: { sendWindow: null } } });
    const old = { ...current, cartRecovery: { ...current.cartRecovery, sendWindow: null } };
    expect(winBackPatch(old, { ...same, hours: null })).toEqual({ ok: false, error: "Nothing has changed, so nothing was saved." });
  });
  it("a store with no quiet hours sends none until the merchant sets some, then sends them whole", () => {
    const old = { ...current, cartRecovery: { enabled: false, delayMinutes: 60, secondReminder: false } };
    expect(winBackPatch(old, { ...same, enabled: true, hours: null })).toEqual({ ok: true, patch: { cartRecovery: { enabled: true } } });
    expect(winBackPatch(old, { ...same, hours: { startHour: 9, endHour: 21 } })).toEqual({ ok: true, patch: { cartRecovery: { sendWindow: { startHour: 9, endHour: 21 } } } });
  });
  it("never touches the broadcasts switch", () => {
    const r = winBackPatch(current, { ...same, enabled: true });
    expect(r.ok && "broadcasts" in r.patch).toBe(false);
  });
});

describe("audience wording", () => {
  it("a product broadcast without a known title does not claim one product", () => {
    expect(audienceSentence({ kind: "bought_product", sourceProductId: "7" })).toBe("Bought a product you chose");
  });
});

describe("money and dates follow the merchant, not India", () => {
  it("moneyMinor uses the formatter it is given", () => {
    const fmt = (n: number, o?: Intl.NumberFormatOptions) => `fmt:${n}:${o?.currency}`;
    expect(moneyMinor(125000, "USD", fmt)).toBe("fmt:1250:USD");
  });
  it("confirmSentence uses the date formatter it is given", () => {
    expect(confirmSentence(2, "", new Date("2026-12-05T10:00:00Z"), () => "WHEN")).toContain("at WHEN");
  });
});

describe("cart page words", () => {
  it("hours and quiet hours", () => {
    expect(hourWords(9)).toBe("9 am");
    expect(hourWords(12)).toBe("12 pm");
    expect(hourWords(21)).toBe("9 pm");
    expect(quietHoursWords({ startHour: 9, endHour: 21 })).toBe("No messages 9 pm – 9 am");
  });
  it("read rate is a dash, never 0%, when none was kept", () => {
    expect(readRateWords(null)).toBe("—");
    expect(readRateWords(0.456)).toBe("46%");
  });
  it("fees are an estimate billed by Meta, or say they cannot be estimated", () => {
    expect(feesLine({ currency: "INR", totalMinor: 120000 })).toContain("billed by Meta");
    // to the currency's own decimals; under one unit is said so, never "₹0" or "about ₹0.79" rounded away
    expect(feesLine({ currency: "INR", totalMinor: 124050 })).toContain("1,240.50");
    expect(feesLine({ currency: "INR", totalMinor: 79 })).toContain("under 1 INR");
    expect(feesLine({ currency: "JPY", totalMinor: 0 })).toContain("under 1 JPY");
    expect(feesLine({ currency: "JPY", totalMinor: 440 })).toContain("440");
    expect(feesLine(null)).toContain("cannot estimate");
  });
  it("labels the reminders", () => {
    // by step: a delay changed since a reminder went out must not relabel it
    expect(reminderLabel(1)).toBe("First reminder");
    expect(reminderLabel(2)).toBe("Second reminder, 24 hours after");
    // the wait recorded when it went out wins; one sent before it was kept is named by its step
    expect(reminderShort({ step: 1, sentAt: "x", status: "read", delayMinutes: 60 })).toBe("1 hour: read");
    expect(reminderShort({ step: 1, sentAt: "x", status: "read", delayMinutes: 30 })).toBe("30 minutes: read");
    expect(reminderShort({ step: 2, sentAt: "x", status: "delivered", delayMinutes: 1440 })).toBe("24 hours: delivered");
    expect(reminderShort({ step: 1, sentAt: "x", status: "read", delayMinutes: null })).toBe("First reminder: read");
    expect(reminderShort({ step: 1, sentAt: "x", status: "read" })).toBe("First reminder: read");
    expect(reminderShort({ step: 2, sentAt: "x", status: "failed" })).toBe("Second reminder: not delivered");
  });
  it("now words per outcome", () => {
    const base = { outcomeLabel: "Reminded" };
    expect(nowWords({ ...base, outcome: "ordered_after_reminder", next: null }, 60, null)).toBe("Ordered · recovered");
    expect(nowWords({ ...base, outcome: "waiting", next: { step: 2, at: "x" } }, 60, "tomorrow")).toBe("24-hour reminder tomorrow");
    expect(nowWords({ ...base, outcome: "waiting", next: { step: 1, at: "x" } }, 60, "today")).toBe("1-hour reminder today");
  });
  it("whenWord uses the store's calendar", () => {
    const now = new Date("2026-12-01T18:00:00Z");
    expect(whenWord("2026-12-01T17:00:00Z", now, "Asia/Kolkata")).toBe("due now");
    expect(whenWord("2026-12-01T20:00:00Z", now, "Asia/Kolkata")).toBe("tomorrow");
    expect(whenWord("2026-12-01T20:00:00Z", now, "America/New_York")).toBe("today");
  });
  it("safeZone returns a zone the browser can read and null for any other", () => {
    expect(safeZone("Asia/Kolkata")).toBe("Asia/Kolkata");
    expect(safeZone("Not/AZone")).toBeNull();
    expect(safeZone(null)).toBeNull();
    expect(safeZone(undefined)).toBeNull();
    expect(safeZone("")).toBeNull();
  });
  it("whenWord never throws: an unreadable zone or date falls back to the moment in UTC, or 'soon'", () => {
    const now = new Date("2026-12-01T18:00:00Z");
    expect(whenWord("2026-12-04T20:00:00Z", now, "Not/AZone")).toBe("2026-12-04 20:00 UTC");
    expect(whenWord("garbage", now, "Asia/Kolkata")).toBe("soon");
  });
  it("cart hours read from settings an older api sent without them", () => {
    expect(cartHoursOf({})).toBeNull();
    expect(cartHoursOf({ sendWindow: null })).toBeNull();
    expect(cartHoursOf({ sendWindow: { startHour: 10, endHour: 20 } })).toEqual({ startHour: 10, endHour: 20 });
  });
});
