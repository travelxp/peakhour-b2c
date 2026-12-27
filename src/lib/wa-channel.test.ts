import { describe, expect, it } from "vitest";
import { feeText, filterChips, filterRows, languageLine, listFootnote, needsHeadline, needsRows, nothingBlockedText, windowText, type MessageList, type MessageRow } from "./wa-channel";

const row = (over: Partial<MessageRow> & { key: string }): MessageRow => ({
  source: "yours", name: over.key, title: over.key, kind: "offer", snippet: null, languages: [{ language: "en", languageName: "English", state: "approved", reason: null, id: "i1" }], usedIn: null,
  flags: { needs: false, meta: false, ready: true, draft: false }, bucket: "ready", next: { kind: "add_language", label: "Add a language", id: "i1" }, editable: true, problem: null, changedBy: null, changedAt: null, ...over,
});
const refused = row({ key: "order_delayed", title: "Order delayed", flags: { needs: true, meta: false, ready: false, draft: false }, bucket: "needs", problem: "A service message can't include an offer", languages: [{ language: "en", languageName: "English", state: "refused", reason: "x", id: "i2" }], next: { kind: "fix", label: "Fix", id: "i2" } });
const paused = row({ key: "spice", title: "Weekend spice offer", flags: { needs: true, meta: false, ready: false, draft: false }, bucket: "needs", languages: [{ language: "en", languageName: "English", state: "paused", reason: null, id: "i3" }], next: { kind: "write_new", label: "Write a new one", id: "i3" } });
const peak = row({ key: "peakhour:cart", source: "peakhour", title: "Cart reminder", editable: false, flags: { needs: true, meta: false, ready: false, draft: false }, bucket: "needs", problem: "Meta did not approve this.", languages: [{ language: "en", languageName: "English", state: "refused", reason: "r" }], next: { kind: "peakhour", label: "Peakhour is on it" } });
const ready = row({ key: "hampers", title: "Christmas hampers", snippet: "Christmas hampers from Table Story ship until 17 Dec", usedIn: "Promo messages" });
const list: MessageList = { connected: true, rows: [refused, paused, peak, ready], total: 4, languageVersions: 4, counts: { needs: 3, meta: 0, ready: 1, draft: 0 }, peakhour: { ready: 0, total: 1 }, truncated: false };

describe("the message list", () => {
  it("chips carry the counts the api sent", () => {
    expect(filterChips(list).map((c) => [c.label, c.count])).toEqual([["All", 4], ["Needs you", 3], ["With Meta", 0], ["Ready to send", 1], ["Drafts", 0]]);
  });
  it("a chip keeps only that flag, and search reads title, snippet, used in and language", () => {
    expect(filterRows(list.rows, "needs", "").map((r) => r.key)).toEqual(["order_delayed", "spice", "peakhour:cart"]);
    expect(filterRows(list.rows, "all", "promo").map((r) => r.key)).toEqual(["hampers"]);
    expect(filterRows(list.rows, "all", "ship until").map((r) => r.key)).toEqual(["hampers"]);
    expect(filterRows(list.rows, "ready", "diwali")).toEqual([]);
  });
  it("names each language's state in plain words", () => {
    expect(languageLine(refused.languages[0]!)).toBe("English · not approved");
    expect(languageLine({ language: "ml", languageName: "Malayalam", state: "waiting", reason: null })).toBe("Malayalam · with Meta");
    expect(languageLine(ready.languages[0]!)).toBe("English");
  });
  it("says how many messages and language versions there are", () => {
    expect(listFootnote({ ...list, total: 10, languageVersions: 13 })).toBe("10 messages in 13 language versions.");
    expect(listFootnote({ ...list, total: 1, languageVersions: 1 })).toBe("1 message in 1 language version.");
  });
});

describe("Needs you", () => {
  const rows = needsRows(list.rows);
  it("lists every blocked message with Meta's reason and a way out", () => {
    expect(rows.map((r) => r.title)).toEqual(["Meta refused “Order delayed”", "Meta paused “Weekend spice offer”", "Meta did not approve “Cart reminder”"]);
    expect(rows[0]).toMatchObject({ meta: "Meta said: A service message can't include an offer", verb: "Fix the message", href: "/dashboard/content/whatsapp/templates/i2" });
    expect(rows[1]!.verb).toBe("See the message");
  });
  it("Peakhour's own message is not opened (it has no editor); it says Peakhour fixes it", () => {
    expect(rows[2]).toMatchObject({ verb: "See the list", href: "/dashboard/content/whatsapp/templates" });
  });
  it("counts in a sentence that reads right for one and many", () => {
    expect(needsHeadline(list.rows)).toBe("3 messages are not going out");
    expect(needsHeadline([refused])).toBe("1 message is not going out");
  });
});

describe("figures", () => {
  it("money is the currency Meta bills in, no decimals when whole", () => {
    expect(feeText(397000, "INR")).toBe("₹3,970");
    expect(feeText(85, "INR")).toBe("₹0.85");
  });
  it("the window reads as one range", () => {
    expect(windowText({ from: "2026-11-03T00:00:00Z", to: "2026-11-30T00:00:00Z" })).toBe("3 to 30 Nov");
  });
});

describe("an empty Needs you", () => {
  const base = { ...list, rows: [], total: 10, counts: { needs: 0, meta: 0, ready: 10, draft: 0 } };
  it("says all ready only when every message is", () => {
    expect(nothingBlockedText(base)).toBe("All 10 messages are ready to send.");
  });
  it("names what is still with Meta or a draft", () => {
    expect(nothingBlockedText({ ...base, counts: { needs: 0, meta: 2, ready: 7, draft: 1 } })).toBe("Nothing is blocked. 7 of 10 messages are ready to send: 2 are with Meta, 1 is a draft.");
  });
});

describe("Peakhour's own messages in Needs you", () => {
  const mk = (next: MessageRow["next"], state: "not_sent" | "stuck") => row({ key: "peakhour:x", source: "peakhour", title: "Cart reminder", editable: false, flags: { needs: true, meta: false, ready: false, draft: false }, bucket: "needs", problem: "words", languages: [{ language: "en", languageName: "English", state, reason: "words" }], next });
  it("a lost connection asks for a reconnect", () => {
    expect(needsRows([mk({ kind: "reconnect", label: "Reconnect WhatsApp" }, "not_sent")])[0]).toMatchObject({ title: "Peakhour can't send “Cart reminder” until you reconnect WhatsApp", verb: "Reconnect WhatsApp", href: "/dashboard/content/whatsapp" });
  });
  it("a message Peakhour cannot send points at support", () => {
    expect(needsRows([mk({ kind: "support", label: "Contact support" }, "stuck")])[0]).toMatchObject({ title: "Peakhour could not send “Cart reminder” to Meta", verb: "Contact support", href: "/dashboard/support" });
  });
});

describe("round 2", () => {
  it("the window is read in UTC, so a viewer's time zone cannot move a day or a month", () => {
    expect(windowText({ from: "2026-11-30T23:30:00Z", to: "2026-12-01T00:30:00Z" })).toBe("30 Nov to 1 Dec");
    expect(windowText({ from: "2026-11-03T00:00:00Z", to: "2026-11-30T23:59:00Z" })).toBe("3 to 30 Nov");
  });
  it("a new language starts from the version changed most recently", async () => {
    const { seedVersionId } = await import("@/components/whatsapp/add-language-dialog");
    const r = { next: { id: "a" }, languages: [{ id: "a", updatedAt: "2026-12-01T00:00:00Z" }, { id: "b", updatedAt: "2026-12-05T00:00:00Z" }, { id: "c", updatedAt: null }] } as never;
    expect(seedVersionId(r)).toBe("b");
    expect(seedVersionId({ next: { id: "z" }, languages: [] } as never)).toBe("z");
  });
});
