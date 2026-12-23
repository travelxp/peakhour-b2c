import { describe, it, expect } from "vitest";
import { addressOf, checkBlock, methodWords, needsSetup, reminderNote, sentLine, setupPhase, type SetupView } from "@/lib/presence-setup";

const V: SetupView = {
  network: "n", label: "Acme", steps: { find: true, draft: true, create: true, verification: true },
  connection: { state: "connected", managedCount: 1, managesPlace: false, managesChosen: false, manageUrl: null, connectHref: null, pickerPath: null },
  canEdit: true, canCreate: true, writes: { released: true, reason: null }, find: null, draft: null, verified: false, place: null, createStarted: false, verification: null,
};

describe("needsSetup", () => {
  it("is false with no answer, with no step offered, and for a connected business with no place made here", () => {
    expect(needsSetup(undefined, null)).toBe(false);
    expect(needsSetup({ ...V, steps: { find: false, draft: false, create: false, verification: false } }, null)).toBe(false);
    expect(needsSetup(V, null)).toBe(false);
  });
  it("keeps the Overview for a connection whose token lapsed, even with an unverified place", () => {
    const lapsed = { ...V, connection: { ...V.connection, state: "needs_reconnect" as const } };
    expect(needsSetup(lapsed, null)).toBe(false);
    expect(needsSetup({ ...lapsed, place: { ref: "p", via: "created" as const, linked: true } }, null)).toBe(false);
  });
  it("is true with no connection, no managed place, or an unverified place", () => {
    expect(needsSetup({ ...V, connection: { ...V.connection, state: "not_connected" } }, null)).toBe(true);
    expect(needsSetup({ ...V, connection: { ...V.connection, managedCount: 0 } }, null)).toBe(true);
    const placed = { ...V, place: { ref: "p", via: "created" as const, linked: true } };
    expect(needsSetup(placed, false)).toBe(true);
    expect(needsSetup(placed, null)).toBe(true);
    expect(needsSetup(placed, true)).toBe(false);
    // stored as verified: no live read needed
    expect(needsSetup({ ...placed, verified: true }, null)).toBe(false);
  });
});

describe("setupPhase", () => {
  it("walks find, prepare, connect, create, verify, done", () => {
    const off = { ...V, connection: { ...V.connection, state: "not_connected" as const, managedCount: 0 } };
    expect(setupPhase(off, null)).toBe("find");
    expect(setupPhase({ ...off, find: { searchedAt: "", query: { name: "a" }, hits: [], decision: "none", chosenRef: null } }, null)).toBe("prepare");
    expect(setupPhase({ ...off, find: { searchedAt: "", query: { name: "a" }, hits: [], decision: "none", chosenRef: null }, draft: { confirmedAt: "x" } as never }, null)).toBe("connect");
    expect(setupPhase({ ...V, draft: { confirmedAt: "x" } as never }, null)).toBe("create");
    const placed = { ...V, place: { ref: "p", via: "created" as const, linked: true } };
    expect(setupPhase(placed, false)).toBe("verify");
    expect(setupPhase(placed, true)).toBe("done");
  });
});

describe("words", () => {
  it("names methods, dates and the reminder only from what is known", () => {
    expect(methodWords("postcard")).toBe("A postcard");
    expect(methodWords("unheard")).toBe("Another way");
    expect(sentLine({ method: "postcard", requestedAt: "2026-12-03T10:00:00Z", expectedBy: null })).toBe("A postcard was sent on 3 Dec.");
    expect(sentLine({ method: "postcard", requestedAt: null, expectedBy: null })).toBeNull();
    expect(reminderNote({ reminderDueAt: null, reminderSent: false })).toBeNull();
    expect(reminderNote({ reminderDueAt: "2026-12-08T00:00:00Z", reminderSent: true })).toBeNull();
    expect(reminderNote({ reminderDueAt: "2026-12-08T00:00:00Z", reminderSent: false }, Date.parse("2026-12-01T00:00:00Z"))).toContain("8 Dec");
  });
});

describe("addressOf", () => {
  const blank = { delivery: true, line1: "", line2: "", city: "", region: "", postalCode: "", country: "" };
  it("never sends an empty country, and a delivery-only form sends only what was typed", () => {
    expect(addressOf(blank)).toEqual({});
    expect(addressOf({ ...blank, country: "IN" })).toEqual({ country: "IN" });
    expect(addressOf({ ...blank, city: "Pune", country: "IN" })).toEqual({ city: "Pune", country: "IN" });
  });
  it("a visiting form sends every field so a blank one clears it, but still not a blank country", () => {
    expect(addressOf({ ...blank, delivery: false, line1: "1 High St" })).toEqual({ line1: "1 High St", line2: "", city: "", region: "", postalCode: "" });
  });
});

describe("checkBlock", () => {
  const base = { method: "postcard", requestedAt: "2026-11-28T10:00:00Z", expectedBy: "2026-12-03T10:00:00Z", codeValidDays: 30, sentTo: "12 MG Road, Kochi" };
  it("says each part only when known, and the day in the business zone", () => {
    expect(checkBlock(base, "UTC")).toEqual({ sent: "postcard sent 28 Nov", to: "Postcard to 12 MG Road, Kochi", arrives: "Usually arrives in about 5 days.", valid: "The code on it is valid for 30 days.", noun: "postcard" });
    // 23:30 UTC on 28 Nov is already 29 Nov in Kochi: the BUSINESS zone decides the day, not the browser
    expect(checkBlock({ ...base, requestedAt: "2026-11-28T23:30:00Z" }, "Asia/Kolkata")?.sent).toBe("postcard sent 29 Nov");
    expect(checkBlock({ ...base, sentTo: null, codeValidDays: null, expectedBy: null }, "UTC")).toMatchObject({ to: null, arrives: null, valid: null });
    expect(checkBlock({ ...base, requestedAt: null }, "UTC")).toBeNull();
    expect(checkBlock({ ...base, method: undefined }, "UTC")).toBeNull();
    expect(checkBlock({ ...base, codeValidDays: 0 }, "UTC")?.valid).toBeNull();
  });
});
