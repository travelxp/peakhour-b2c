import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { askRules, canSwitchOn, channelPickable, clampDays, countsLine, feeLine, orderChannels, parseDays, summaryLine, toggleChannel, whyNotReady, type AskChannel, type ReviewAsk } from "./presence-review-ask";

const email: AskChannel = { key: "email", label: "Email", ready: false, why: "no_sender" };
const wa: AskChannel = { key: "whatsapp", label: "WhatsApp", ready: true, feeNote: "billed by Meta" };
const base = (over: Partial<ReviewAsk> = {}): ReviewAsk => ({ mode: "off", channels: [], delayDays: 3, setAt: null, available: [email, wa], capDays: 90, counts: { days: 30, sent: 0, followed: 0, followDays: 14 }, canChoose: true, canEdit: true, ...over });

describe("rules said before it is switched on", () => {
  const rules = askRules({ delayDays: 3, capDays: 90 }).join(" ");
  it("every delivered order, consent only, delay, caps, a way to stop, and no reward", () => {
    expect(rules).toMatch(/Every delivered order is asked, whatever the customer thought/);
    expect(rules).toMatch(/Only customers who agreed/);
    expect(rules).toMatch(/3 days after delivery/);
    expect(rules).toMatch(/90 days/);
    expect(rules).toMatch(/unsubscribe link, or a STOP reply/);
    expect(rules).toMatch(/never offer anything in return/);
  });
  it("names no network, and no money sign", () => {
    expect(rules).not.toMatch(/google|yelp|bing|apple|tiktok|twitter|gbp|[₹£$]/i);
  });
});

describe("switching on", () => {
  it("needs an owner or admin, a channel, and a channel that is ready", () => {
    expect(canSwitchOn(base({ canChoose: false }), ["whatsapp"])).toMatchObject({ ok: false, why: expect.stringMatching(/owner or admin/) });
    expect(canSwitchOn(base(), [])).toMatchObject({ ok: false, why: "Choose at least one channel." });
    expect(canSwitchOn(base(), ["email"])).toMatchObject({ ok: false, why: "Email is not ready yet." });
    expect(canSwitchOn(base(), ["whatsapp"])).toEqual({ ok: true });
  });
  it("a chosen channel the api no longer lists is not ready, and two not ready use the plural", () => {
    expect(canSwitchOn(base(), ["gone"])).toMatchObject({ ok: false, why: expect.stringMatching(/no longer available/) });
    const sms: AskChannel = { key: "contact", label: "Phone", ready: false, why: "x" };
    expect(canSwitchOn(base({ available: [email, sms, wa] }), ["email", "contact"])).toMatchObject({ ok: false, why: "Email and Phone are not ready yet." });
  });
  it("a channel that is not ready cannot be picked, but a chosen one can be taken off", () => {
    expect(channelPickable(email, [])).toBe(false);
    expect(channelPickable(email, ["email"])).toBe(true);
    expect(channelPickable(wa, [])).toBe(true);
  });
  it("toggles a channel and keeps the delay between 1 and 14", () => {
    expect(toggleChannel(["email"], "whatsapp")).toEqual(["email", "whatsapp"]);
    expect(toggleChannel(["email", "whatsapp"], "email")).toEqual(["whatsapp"]);
    expect([clampDays(0), clampDays(99), clampDays(5.9), clampDays(Number.NaN)]).toEqual([1, 14, 5, 3]);
  });
});

describe("days typed and channel order", () => {
  it("the days box is read only when saved: whole 1 to 14, else nothing", () => {
    expect([parseDays("1"), parseDays("14"), parseDays(" 7 "), parseDays(""), parseDays("0"), parseDays("15"), parseDays("2.5"), parseDays("1x")]).toEqual([1, 14, 7, null, null, null, null, null]);
    expect(parseDays("1")).toBe(1);
  });
  it("chosen channels come back in the api order, dropping any it does not list", () => {
    expect(orderChannels([email, wa], ["whatsapp", "email", "gone"])).toEqual(["email", "whatsapp"]);
  });
  it("says the try order when more than one channel is on", () => {
    expect(summaryLine(base({ mode: "on", channels: ["email", "whatsapp"] }))).toMatch(/tried in this order/);
    expect(summaryLine(base({ mode: "on", channels: ["whatsapp"] }))).not.toMatch(/tried in this order/);
  });
  it("the follow window comes from the api, not a fixed number", () => {
    expect(countsLine({ days: 30, sent: 2, followed: 2, followDays: 21 })).toMatch(/within 21 days/);
  });
});

describe("words", () => {
  it("says the state and the counts plainly, without claiming cause", () => {
    expect(summaryLine(base())).toBe("Off. Nobody is asked for a review.");
    expect(summaryLine(base({ mode: "on", channels: ["whatsapp"], delayDays: 1 }))).toBe("On. Customers are asked 1 day after delivery by WhatsApp.");
    expect(countsLine({ days: 30, sent: 0, followed: 0, followDays: 14 })).toBe("No review requests sent yet.");
    expect(countsLine({ days: 30, sent: 12, followed: 1, followDays: 14 })).toBe("12 review requests sent in the last 30 days. 1 review followed within 14 days.");
    expect(countsLine({ days: 30, sent: 12, followed: 1, followDays: 14 })).not.toMatch(/because|caused|thanks to|resulted/i);
  });
  it("a not-ready code becomes a sentence; an unknown code gets a plain one", () => {
    expect(whyNotReady("no_sender")).toMatch(/no email service/);
    expect(whyNotReady("zzz")).toBe("Not ready yet.");
  });
});

describe("fee", () => {
  it("says what the chosen channels say about themselves, and nothing else", () => {
    expect(feeLine(base(), ["whatsapp"])).toBe("Free from Peakhour. billed by Meta");
    expect(feeLine(base(), [])).toBe("Free from Peakhour.");
  });
});

describe("wiring", () => {
  const src = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
  it("the Reviews page draws the card where the placeholder was", () => {
    const page = src("../components/presence/reviews-page.tsx");
    expect(page).toContain("<ReviewAskCard />");
    expect(page).not.toContain("DELIVERY_EMAIL_WHY");
  });
  it("Settings > Autonomy lists its own card, one line in the shared list", () => {
    expect(src("../app/(site)/dashboard/settings/autonomy/_components/autonomy-screen.tsx")).toContain("<ReviewAskAutonomyCard />");
  });
  it("the api client reads and writes the one endpoint", () => {
    const api = src("./api/presence.ts");
    expect(api).toContain('api.get<ReviewAsk>("/v1/presence/reviews/ask")');
    expect(api).toContain('api.put<ReviewAskInput>("/v1/presence/reviews/ask", input)');
  });
  it("neither card reads a rating or offers a reward", () => {
    const code = [src("../components/presence/review-ask-card.tsx"), src("../app/(site)/dashboard/settings/autonomy/_components/review-ask-card.tsx")].join("\n");
    expect(code).not.toMatch(/rating|sentiment|discount|coupon|reward/i);
  });
});
