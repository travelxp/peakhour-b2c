import { describe, it, expect } from "vitest";
import type { ActivityRow, ConversationMessage, WhatsAppPerson } from "@/lib/api/control-plane";
import {
  CHIP_LIMIT,
  chatSubtitle,
  highlightParts,
  messageMeta,
  nextNow,
  possessive,
  searchPlaceholder,
  CHAT_NO_MATCH,
  chatTitle,
  chipWhen,
  clockTime,
  dayHeading,
  defaultPerson,
  findPeople,
  groupActivityByDay,
  groupChatByDay,
  personChips,
  personName,
  rowTime,
  showsPersonPicker,
  CHAT_NO_MESSAGES,
  SHOW_OLDER_DAYS,
  TAPPED_BUTTON_TEXT,
} from "./whatsapp-people";
import { CONVERSATION_FAILED_TEXT, conversationView, type ConversationEntry } from "./control-plane-conversation";

/**
 * Settings > Peakhour on WhatsApp: dates like WhatsApp, in the BUSINESS's zone,
 * and the person switcher's chips. The zones below are far from any host zone
 * (and from UTC), so a day decided in the host's or UTC would be the wrong one.
 */

const AUCKLAND = "Pacific/Auckland"; // UTC+13 in December
const LA = "America/Los_Angeles"; // UTC-8 in December
const NOW = Date.parse("2026-12-14T20:00:00Z"); // Auckland: Tue 15 Dec 09:00; LA: Mon 14 Dec 12:00; UTC: Mon 14 Dec

const msg = (text: string, sentAt: string, sender: ConversationMessage["sender"] = "merchant"): ConversationMessage => ({ sender, text, sentAt });

describe("dayHeading", () => {
  const today = "2026-12-14"; // a Monday
  it("Today, Yesterday, the weekday inside the last 7 days, else the date", () => {
    expect(dayHeading("2026-12-14", today)).toBe("Today");
    expect(dayHeading("2026-12-13", today)).toBe("Yesterday");
    expect(dayHeading("2026-12-12", today)).toBe("Saturday");
    expect(dayHeading("2026-12-08", today)).toBe("Tuesday"); // 6 days ago
    expect(dayHeading("2026-12-07", today)).toBe("7 Dec"); // 7 days ago is a date, not "Monday"
    expect(dayHeading("2026-11-28", today)).toBe("28 Nov");
  });
  it("adds the year once it is not this one", () => {
    expect(dayHeading("2025-11-28", today)).toBe("28 Nov 2025");
    expect(dayHeading("2026-01-02", "2026-01-05")).toBe("Friday"); // 3 days before Mon 5 Jan 2026
    expect(dayHeading("2025-12-31", "2026-01-03")).toBe("Wednesday");
    expect(dayHeading("2025-12-20", "2026-01-03")).toBe("20 Dec 2025");
  });
  it("a day after today (clock skew) is a date, never Today", () => {
    expect(dayHeading("2026-12-15", today)).toBe("15 Dec");
  });
});

describe("clockTime and chipWhen", () => {
  it("lower-case am/pm, in the zone given", () => {
    expect(clockTime(Date.parse("2026-12-14T09:40:00Z"), "UTC")).toBe("9:40 am");
    expect(clockTime(Date.parse("2026-12-14T21:05:00Z"), "UTC")).toBe("9:05 pm");
    expect(clockTime(Date.parse("2026-12-14T09:40:00Z"), AUCKLAND)).toBe("10:40 pm");
  });
  it("the clock today, then yesterday, the weekday, then the date", () => {
    expect(chipWhen("2026-12-14T09:40:00Z", NOW, "UTC")).toBe("9:40 am");
    expect(chipWhen("2026-12-13T09:40:00Z", NOW, "UTC")).toBe("yesterday");
    expect(chipWhen("2026-12-09T09:40:00Z", NOW, "UTC")).toBe("Wednesday");
    expect(chipWhen("2026-12-04T09:40:00Z", NOW, "UTC")).toBe("4 Dec");
    expect(chipWhen("2025-12-04T09:40:00Z", NOW, "UTC")).toBe("4 Dec 2025");
    expect(chipWhen(null, NOW, "UTC")).toBeNull();
    expect(chipWhen("not a date", NOW, "UTC")).toBeNull();
  });
  it("decides the day in the business zone, not UTC", () => {
    // 10:30Z on the 14th is that evening's 23:30 in Auckland, where "now" is already the 15th.
    const at = "2026-12-14T10:30:00Z";
    expect(chipWhen(at, NOW, "UTC")).toBe("10:30 am");
    expect(chipWhen(at, NOW, AUCKLAND)).toBe("yesterday");
  });
});

describe("groupChatByDay: Today first, messages inside a day oldest to latest", () => {
  it("orders days newest first and each day's messages oldest first", () => {
    const messages = [
      msg("a", "2026-12-12T10:00:00Z"),
      msg("b", "2026-12-12T11:00:00Z", "peakhour"),
      msg("c", "2026-12-13T10:00:00Z"),
      msg("d", "2026-12-14T08:00:00Z"),
      msg("e", "2026-12-14T09:00:00Z", "peakhour"),
    ];
    const days = groupChatByDay(messages, { nowMs: NOW, timeZone: "UTC" });
    expect(days.map((d) => d.label)).toEqual(["Today", "Yesterday", "Saturday"]);
    expect(days.map((d) => d.items.map((m) => m.text))).toEqual([["d", "e"], ["c"], ["a", "b"]]);
  });

  it("splits a day at the BUSINESS's midnight, in a zone far from UTC and from the host", () => {
    // Auckland: 14 Dec 11:30Z is 15 Dec 00:30 (Today); 14 Dec 10:30Z is 14 Dec 23:30 (Yesterday).
    const messages = [msg("late yesterday", "2026-12-14T10:30:00Z"), msg("early today", "2026-12-14T11:30:00Z")];
    const auckland = groupChatByDay(messages, { nowMs: NOW, timeZone: AUCKLAND });
    expect(auckland.map((d) => [d.key, d.label, d.items.map((m) => m.text)])).toEqual([
      ["2026-12-15", "Today", ["early today"]],
      ["2026-12-14", "Yesterday", ["late yesterday"]],
    ]);
    // The same two messages in UTC are one day.
    expect(groupChatByDay(messages, { nowMs: NOW, timeZone: "UTC" })).toHaveLength(1);
    // In Los Angeles both are the same day, and it is today there.
    const la = groupChatByDay(messages, { nowMs: NOW, timeZone: LA });
    expect(la.map((d) => d.label)).toEqual(["Today"]);
  });

  it("a day this year and a day last year read differently, and a quiet chat has no days", () => {
    const days = groupChatByDay([msg("x", "2025-11-28T10:00:00Z"), msg("y", "2026-11-28T10:00:00Z")], { nowMs: NOW, timeZone: "UTC" });
    expect(days.map((d) => d.label)).toEqual(["28 Nov", "28 Nov 2025"]);
    expect(groupChatByDay([], { nowMs: NOW, timeZone: "UTC" })).toEqual([]);
  });

  it("an unreadable time goes last under its own heading", () => {
    const days = groupChatByDay([msg("bad", "nope"), msg("ok", "2026-12-14T08:00:00Z")], { nowMs: NOW, timeZone: "UTC" });
    expect(days.map((d) => d.label)).toEqual(["Today", "Date unknown"]);
  });
});

describe("groupActivityByDay: days newest first, rows newest first inside a day", () => {
  const row = (id: string, occurredAt: string): ActivityRow => ({
    id,
    occurredAt,
    outcome: "command_handled",
    domain: null,
    command: null,
    action: null,
    actor: null,
    actorMasked: null,
    confirmed: null,
    businessId: null,
  });
  it("keeps the api's newest-first order and heads each day", () => {
    const rows = [row("3", "2026-12-14T09:00:00Z"), row("2", "2026-12-14T08:00:00Z"), row("1", "2026-12-13T08:00:00Z")];
    const days = groupActivityByDay(rows, { nowMs: NOW, timeZone: "UTC" });
    expect(days.map((d) => [d.label, d.items.map((r) => r.id)])).toEqual([
      ["Today", ["3", "2"]],
      ["Yesterday", ["1"]],
    ]);
  });
  it("keeps rows of one instant in the api's order", () => {
    const rows = [row("b", "2026-12-14T09:00:00Z"), row("a", "2026-12-14T09:00:00Z"), row("c", "2026-12-14T08:00:00Z")];
    const [today] = groupActivityByDay(rows, { nowMs: NOW, timeZone: "UTC" });
    expect(today!.items.map((r) => r.id)).toEqual(["b", "a", "c"]);
  });
  it("uses the business zone for the day and the time", () => {
    const rows = [row("1", "2026-12-14T11:30:00Z")];
    const [day] = groupActivityByDay(rows, { nowMs: NOW, timeZone: AUCKLAND });
    expect(day!.label).toBe("Today");
    expect(rowTime("2026-12-14T11:30:00Z", AUCKLAND)).toBe("12:30 am");
    expect(rowTime("garbage", AUCKLAND)).toBe("");
  });
});

const person = (id: string, name: string | null, lastMessageAt: string | null, over: Partial<WhatsAppPerson> = {}): WhatsAppPerson => ({
  contactId: `c_${id}`,
  userId: `u_${id}`,
  name,
  role: "editor",
  maskedNumber: "+9198XXXXXX07",
  verifiedAt: "2026-12-04T10:00:00Z",
  lastMessageAt,
  isSelf: false,
  ...over,
});
const PEOPLE = [
  person("1", "Asha", "2026-12-14T09:40:00Z"),
  person("2", "Ben", "2026-12-13T09:40:00Z"),
  person("3", "Chen", "2026-12-12T09:40:00Z"),
  person("4", "Dev", "2026-12-04T09:40:00Z"),
  person("5", "Esha", "2026-11-04T09:40:00Z"),
  person("6", "Farah", null),
];

describe("personChips: the 4 most recent, then N more", () => {
  it("shows the 4 most recent and puts the rest in the menu, in order", () => {
    const { chips, more } = personChips(PEOPLE, null);
    expect(CHIP_LIMIT).toBe(4);
    expect(chips.map((p) => p.name)).toEqual(["Asha", "Ben", "Chen", "Dev"]);
    expect(more.map((p) => p.name)).toEqual(["Esha", "Farah"]);
  });
  it("a person picked from the menu takes the last chip for this visit and the displaced one moves to the menu", () => {
    const { chips, more } = personChips(PEOPLE, "c_5");
    expect(chips.map((p) => p.name)).toEqual(["Asha", "Ben", "Chen", "Esha"]);
    expect(more.map((p) => p.name)).toEqual(["Dev", "Farah"]);
  });
  it("picking someone already a chip changes nothing, and an unknown pin is ignored", () => {
    expect(personChips(PEOPLE, "c_2").chips.map((p) => p.name)).toEqual(["Asha", "Ben", "Chen", "Dev"]);
    expect(personChips(PEOPLE, "c_zzz").chips).toHaveLength(4);
  });
  it("four people or fewer have no menu", () => {
    expect(personChips(PEOPLE.slice(0, 4), null).more).toEqual([]);
    expect(personChips([], null)).toEqual({ chips: [], more: [] });
  });
});

describe("findPeople, names and the header", () => {
  it("searches by name, case-insensitively, keeping the order", () => {
    expect(findPeople(PEOPLE, "  E").map((p) => p.name)).toEqual(["Ben", "Chen", "Dev", "Esha"]);
    expect(findPeople(PEOPLE, "esh").map((p) => p.name)).toEqual(["Esha"]);
    expect(findPeople(PEOPLE, "")).toHaveLength(6);
    expect(findPeople(PEOPLE, "zzz")).toEqual([]);
  });
  it("names a person with no name on file a teammate", () => {
    expect(personName({ name: null })).toBe("A teammate");
    expect(personName({ name: "  " })).toBe("A teammate");
    expect(personName({ name: " Asha " })).toBe("Asha");
  });
  it("defaults to the viewer's own chat, else the most recent", () => {
    expect(defaultPerson([PEOPLE[0]!, person("9", "Me", null, { isSelf: true })])!.name).toBe("Me");
    expect(defaultPerson(PEOPLE)!.name).toBe("Asha");
    expect(defaultPerson([])).toBeNull();
  });
  it("titles the chat by person, and the viewer's own as theirs", () => {
    expect(chatTitle(PEOPLE[0]!)).toBe("Asha's chat with Peakhour");
    expect(chatTitle(person("7", "Jonas", null))).toBe("Jonas' chat with Peakhour");
    expect(chatTitle(person("9", "Me", null, { isSelf: true }))).toBe("Me's chat with Peakhour");
  });
  it("the subtitle is the masked number, the lowercase role and the verified date in the business zone", () => {
    expect(chatSubtitle(person("1", "Asha", null, { role: "admin", verifiedAt: "2026-12-04T22:00:00Z" }), "UTC", NOW)).toBe("+9198XXXXXX07 · admin · verified 4 Dec");
    // 22:00Z on the 4th is already the 5th in Auckland.
    expect(chatSubtitle(person("1", "Asha", null, { verifiedAt: "2026-12-04T22:00:00Z" }), AUCKLAND, NOW)).toBe("+9198XXXXXX07 · editor · verified 5 Dec");
    expect(chatSubtitle(person("1", "Asha", null, { role: null, verifiedAt: null, maskedNumber: null }), "UTC", NOW)).toBe("");
  });
  it("the year shows only when the date is not this year", () => {
    expect(chatSubtitle(person("1", "Asha", null, { role: "owner", verifiedAt: "2025-12-31T10:00:00Z" }), "UTC", NOW)).toBe("+9198XXXXXX07 · owner · verified 31 Dec 2025");
    // New Year's Eve in UTC is already next year in Auckland: the year is the business's.
    expect(chatSubtitle(person("1", "Asha", null, { role: "owner", verifiedAt: "2026-12-31T20:00:00Z" }), AUCKLAND, Date.parse("2027-01-02T00:00:00Z"))).toBe("+9198XXXXXX07 · owner · verified 1 Jan");
  });
});

describe("who sees the switcher, and the states of a chat", () => {
  it("only an owner or admin with somebody to pick sees it; everyone else has only their own chat", () => {
    expect(showsPersonPicker(true, PEOPLE)).toBe(true);
    expect(showsPersonPicker(false, PEOPLE)).toBe(false);
    expect(showsPersonPicker(false, PEOPLE.slice(0, 1))).toBe(false);
    expect(showsPersonPicker(true, PEOPLE.slice(0, 1))).toBe(false);
    expect(showsPersonPicker(true, [])).toBe(false);
  });

  it("the copy is the owner's wording", () => {
    expect(CONVERSATION_FAILED_TEXT).toBe("Couldn't load this chat");
    expect(CHAT_NO_MESSAGES).toBe("No messages yet");
    expect(SHOW_OLDER_DAYS).toBe("Show older days");
    expect(TAPPED_BUTTON_TEXT).toBe("tapped a button");
  });

  it("a person with no messages is empty; a failed read is failed, not empty", () => {
    const page = (over: Partial<Extract<ConversationEntry, { kind: "page" }>> = {}): ConversationEntry => ({
      kind: "page",
      messages: [],
      nextCursor: null,
      ...over,
    });
    expect(conversationView({ entries: [page()], status: "success", fetchStatus: "idle" }).kind).toBe("empty");
    expect(conversationView({ entries: undefined, status: "error", fetchStatus: "idle" }).kind).toBe("failed");
    // A quiet last 3 days with older days to show is not an empty chat.
    expect(conversationView({ entries: [page({ nextCursor: "1.abcdef0123456789" })], status: "success", fetchStatus: "idle" }).kind).toBe("messages");
  });

  it("a stored button send keeps its buttons and a tap keeps its flag through the grouping", () => {
    const sent: ConversationMessage = { sender: "peakhour", text: "Launch the boost?", sentAt: "2026-12-14T09:00:00Z", buttons: ["Yes", "Not now"] };
    const tap: ConversationMessage = { sender: "merchant", text: "Yes", sentAt: "2026-12-14T09:01:00Z", tapped: true };
    const [day] = groupChatByDay([sent, tap], { nowMs: NOW, timeZone: "UTC" });
    expect(day!.items).toEqual([sent, tap]);
  });
});

describe("search", () => {
  it("words the placeholder and the possessive", () => {
    expect(possessive("Asha")).toBe("Asha's");
    expect(possessive("Jonas")).toBe("Jonas'");
    expect(searchPlaceholder(PEOPLE[0]!)).toBe("Search Asha's chat…");
    expect(CHAT_NO_MATCH).toBe("No messages match");
  });
  it("cuts a line into plain and matching runs, ignoring case", () => {
    expect(highlightParts("Boost the summer sale, Summer!", "SUMMER")).toEqual([
      { text: "Boost the ", match: false },
      { text: "summer", match: true },
      { text: " sale, ", match: false },
      { text: "Summer", match: true },
      { text: "!", match: false },
    ]);
    expect(highlightParts("nothing here", "zzz")).toEqual([{ text: "nothing here", match: false }]);
    expect(highlightParts("anything", "  ")).toEqual([{ text: "anything", match: false }]);
  });
  it("treats the query as plain text, never a pattern", () => {
    expect(highlightParts("a.b (c) a.b", "a.b")).toEqual([
      { text: "a.b", match: true },
      { text: " (c) ", match: false },
      { text: "a.b", match: true },
    ]);
    expect(highlightParts("x", "(")).toEqual([{ text: "x", match: false }]);
  });
});

describe("message meta and the day clock", () => {
  it("names Peakhour on its own lines only", () => {
    expect(messageMeta("peakhour", "9:40 am")).toBe("Peakhour · 9:40 am");
    expect(messageMeta("merchant", "9:41 am")).toBe("9:41 am");
  });
  it("moves 'now' only when the business's calendar day changes", () => {
    const before = Date.parse("2026-12-14T08:00:00Z"); // UTC: the 14th
    expect(nextNow(before, Date.parse("2026-12-14T23:59:00Z"), "UTC")).toBe(before);
    const after = Date.parse("2026-12-15T00:01:00Z");
    expect(nextNow(before, after, "UTC")).toBe(after);
    // The same two instants are one day in UTC and two in Auckland (UTC+13): the zone decides.
    const a = Date.parse("2026-12-14T10:00:00Z");
    const b = Date.parse("2026-12-14T12:00:00Z");
    expect(nextNow(a, b, "UTC")).toBe(a);
    expect(nextNow(a, b, AUCKLAND)).toBe(b);
  });
});

describe("an unreadable time", () => {
  it("has no clock and never throws, and Peakhour's meta still names the sender", async () => {
    const { clockTime } = await import("./whatsapp-people");
    expect(clockTime(Number.NaN, "UTC")).toBe("");
    expect(messageMeta("peakhour", "")).toBe("Peakhour");
    expect(messageMeta("merchant", "")).toBe("");
  });
});
