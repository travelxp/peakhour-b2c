import { describe, expect, it } from "vitest";
import type { ConversationMessage } from "@/lib/api/control-plane";
import {
  anchorKeyPart,
  apiPageParam,
  CONVERSATION_RECENT_NOTE,
  conversationView,
  dayKeyIn,
  fetchConversationEntry,
  initialConversationParam,
  latestAnchor,
  olderConversationParam,
  RECENT_DAYS,
  zonedDayStart,
  type ConversationEntry,
} from "./control-plane-conversation";

/**
 * The Conversation tab opens on the last 3 calendar days (in the business time
 * zone) and "Show older days" pages back with the cursor. Titles carry an id
 * ([W02]) so the mutation runner can select exactly one test.
 *
 * The zones defeat the shortcuts: the host here is Asia/Kolkata, so a day
 * start computed in the HOST's zone would pass a Kolkata case; every zone
 * below is another one, including UTC+14, a 23-hour and a 25-hour day, and a
 * day whose midnight does not exist.
 */

const page = (messages: ConversationMessage[], over: { nextCursor?: string | null } = {}): ConversationEntry => ({
  kind: "page",
  messages,
  nextCursor: over.nextCursor ?? null,
});
const iso = (ms: number) => new Date(ms).toISOString();
const HOUR = 60 * 60 * 1000;

describe("a calendar day in a zone", () => {
  it("[W02] the start of a day is local midnight in the given zone, never the host's", () => {
    expect(iso(zonedDayStart("2026-10-12", "Pacific/Kiritimati"))).toBe("2026-10-11T10:00:00.000Z");
    expect(iso(zonedDayStart("2026-10-12", "Asia/Kathmandu"))).toBe("2026-10-11T18:15:00.000Z");
    expect(iso(zonedDayStart("2026-10-12", "Pacific/Pago_Pago"))).toBe("2026-10-12T11:00:00.000Z");
    expect(iso(zonedDayStart("2026-10-12", "UTC"))).toBe("2026-10-12T00:00:00.000Z");
  });

  it("[W03] a DST day is 23 or 25 hours long, from its own midnight", () => {
    const la = "America/Los_Angeles";
    expect(iso(zonedDayStart("2026-03-08", la))).toBe("2026-03-08T08:00:00.000Z");
    expect(zonedDayStart("2026-03-09", la) - zonedDayStart("2026-03-08", la)).toBe(23 * HOUR);
    expect(iso(zonedDayStart("2026-11-01", la))).toBe("2026-11-01T07:00:00.000Z");
    expect(zonedDayStart("2026-11-02", la) - zonedDayStart("2026-11-01", la)).toBe(25 * HOUR);
  });

  it("[W04] a day whose midnight does not exist starts at its first instant (Santiago, 01:00)", () => {
    // ★Chile springs forward at 24:00: 23:59:59 on the 5th is followed by
    //  01:00 on the 6th. "UTC midnight minus the offset" lands on the 5th.
    const z = "America/Santiago";
    expect(iso(zonedDayStart("2026-09-06", z))).toBe("2026-09-06T04:00:00.000Z");
    expect(dayKeyIn(zonedDayStart("2026-09-06", z) - 1, z)).toBe("2026-09-05");
    expect(dayKeyIn(zonedDayStart("2026-09-06", z), z)).toBe("2026-09-06");
  });
});

describe("where the tab opens and what it asks the api for", () => {
  const NOW = Date.parse("2026-10-21T12:00:00.000Z");

  it("[W06] the latest window is the last 3 CALENDAR days in the zone, measured at fetch time", () => {
    expect(RECENT_DAYS).toBe(3);
    const z = "Pacific/Kiritimati";
    expect(initialConversationParam(latestAnchor(z))).toEqual({ kind: "recent", timeZone: z });
    // 12:00Z on the 21st is 02:00 on the 22nd at UTC+14: the 20th, 21st and 22nd.
    expect(apiPageParam({ kind: "recent", timeZone: z }, NOW)).toEqual({ kind: "window", since: "2026-10-19T10:00:00.000Z" });
    // ★Not 72 hours: an hour later is still the same three days.
    expect(apiPageParam({ kind: "recent", timeZone: z }, NOW + HOUR)).toEqual({ kind: "window", since: "2026-10-19T10:00:00.000Z" });
    // And at 23:59 local on the 22nd too; one minute later it moves a day.
    expect(apiPageParam({ kind: "recent", timeZone: z }, Date.parse("2026-10-22T09:59:00.000Z"))).toEqual({ kind: "window", since: "2026-10-19T10:00:00.000Z" });
    expect(apiPageParam({ kind: "recent", timeZone: z }, Date.parse("2026-10-22T10:00:00.000Z"))).toEqual({ kind: "window", since: "2026-10-20T10:00:00.000Z" });
  });

  it("[W27] the last 3 days across a 25-hour day start at the third day's own midnight", () => {
    // 04:00 PST on 2 Nov in LA: the 2nd, the 1st (25 hours) and 31 Oct (PDT).
    expect(apiPageParam({ kind: "recent", timeZone: "America/Los_Angeles" }, Date.parse("2026-11-02T12:00:00.000Z"))).toEqual({
      kind: "window",
      since: "2026-10-31T07:00:00.000Z",
    });
  });


  it("[W09] the latest is one entry per zone, and no zone yet is not fetched", () => {
    expect(anchorKeyPart(latestAnchor("Asia/Kolkata"))).toBe("latest@Asia/Kolkata");
    expect(anchorKeyPart(latestAnchor("Asia/Kolkata"))).not.toBe(anchorKeyPart(latestAnchor("Europe/London")));
    expect(anchorKeyPart(null)).toBe("pending");
  });

  it("[W10] the api is asked in instants at the time given, and a step is passed as it is", async () => {
    const seen: unknown[] = [];
    const fetchPage = async (p: unknown) => {
      seen.push(p);
      return { messages: [], nextCursor: "1.0000000000000000" };
    };
    expect(await fetchConversationEntry(fetchPage, { kind: "recent", timeZone: "UTC" }, NOW)).toMatchObject({ kind: "page" });
    await fetchConversationEntry(fetchPage, { kind: "older", cursor: "1.0000000000000000" }, NOW);
    expect(seen[0]).toEqual({ kind: "window", since: "2026-10-19T00:00:00.000Z" });
    expect(seen[1]).toEqual({ kind: "older", cursor: "1.0000000000000000" });
    expect(initialConversationParam(latestAnchor("UTC"))).toEqual({ kind: "recent", timeZone: "UTC" });
  });

  it("[W11] the older page is asked with the last page's cursor; none at the end or after a refusal", () => {
    expect(olderConversationParam(page([], { nextCursor: "9.0000000000000000" }))).toEqual({ kind: "older", cursor: "9.0000000000000000" });
    expect(olderConversationParam(page([]))).toBeNull();
    expect(olderConversationParam({ kind: "refused", reason: "forbidden" })).toBeNull();
  });
});

describe("a quiet window is not an empty conversation", () => {
  const idle = { status: "success" as const, fetchStatus: "idle" as const };

  it("[W12] no messages in the window but older ones exist: the box opens", () => {
    expect(conversationView({ entries: [page([], { nextCursor: "1.0000000000000000" })], ...idle })).toEqual({
      kind: "messages",
      messages: [],
    });
  });

  it("[W14] no messages and nothing older: the conversation is empty", () => {
    expect(conversationView({ entries: [page([])], ...idle })).toEqual({ kind: "empty" });
  });

  it("[W15] the recent note names the window and the button", () => {
    expect(RECENT_DAYS).toBe(3);
    expect(CONVERSATION_RECENT_NOTE).toBe('Showing the last 3 days first. Press "Show older days" for more.');
  });

  it("[W31] a memoised day start is the same answer, per day and per zone", () => {
    const a = zonedDayStart("2026-10-12", "Asia/Kathmandu");
    expect(zonedDayStart("2026-10-12", "Asia/Kathmandu")).toBe(a);
    expect(zonedDayStart("2026-10-12", "Pacific/Kiritimati")).not.toBe(a);
    expect(zonedDayStart("2026-10-13", "Asia/Kathmandu")).toBe(a + 24 * HOUR);
  });
});
