import { describe, expect, it } from "vitest";
import { agoWords, bucketOf, isBroken, matchWords, matchesQuery, metaLine, needsYou, parseFilter, roleOf, stateOf, usedMost, usedWords, whereWords } from "./source-view";
import type { TrustedSource } from "../types";

const NOW = new Date("2026-12-21T12:00:00Z");
const src = (over: Partial<TrustedSource> = {}): TrustedSource => ({
  _id: "s1", orgId: "o", businessId: "b", type: "website", identifier: "https://spicetradeweekly.example/", displayName: "Spice Trade Weekly",
  origin: "user_suggested", status: "active", trustScore: 0.82, fetchFrequency: "daily", usageCount: 9, lastSuccessfulFetchAt: "2026-12-21T10:00:00Z", ...over,
});

describe("words", () => {
  it("says how long ago in plain steps", () => {
    expect(agoWords("2026-12-21T11:59:40Z", NOW)).toBe("just now");
    expect(agoWords("2026-12-21T11:15:00Z", NOW)).toBe("45 minutes ago");
    expect(agoWords("2026-12-21T10:00:00Z", NOW)).toBe("2 hours ago");
    expect(agoWords("2026-12-21T11:00:00Z", NOW)).toBe("1 hour ago");
    expect(agoWords("2026-12-20T09:00:00Z", NOW)).toBe("yesterday");
    expect(agoWords("2026-12-17T12:00:00Z", NOW)).toBe("4 days ago");
    expect(agoWords("2026-11-24T12:00:00Z", NOW)).toBe("on 24 Nov");
    expect(agoWords(undefined, NOW)).toBeNull();
    expect(agoWords("nonsense", NOW)).toBeNull();
  });
  it("says how often it was used", () => {
    expect([0, undefined, 1, 9].map(usedWords)).toEqual(["not used yet", "not used yet", "used once", "used 9 times"]);
  });
  it("shows an address without the scheme, a channel and a file by what they are", () => {
    expect(whereWords(src())).toBe("spicetradeweekly.example");
    expect(whereWords(src({ type: "youtube_channel", identifier: "UC123" }))).toBe("YouTube channel");
    expect(whereWords(src({ type: "uploaded_doc", identifier: "key" }))).toBe("Your file");
    expect(whereWords(src({ type: "x_handle", identifier: "@a" }))).toBe("@a");
  });
});

describe("metaLine", () => {
  it("★a source we read says when, how often and how much it was used", () => {
    expect(metaLine(src(), NOW)).toBe("spicetradeweekly.example · read 2 hours ago · every day · used 9 times");
  });
  it("a source not read yet says so", () => {
    expect(metaLine(src({ lastSuccessfulFetchAt: undefined, usageCount: 0, fetchFrequency: "manual" }), NOW)).toBe("spicetradeweekly.example · not read yet · only when asked · not used yet");
  });
  it("★a kind of source Peakhour cannot read yet never says it was read", () => {
    const m = metaLine(src({ type: "instagram_handle", identifier: "@kerala", readable: false, usageCount: 0 }), NOW);
    expect(m).toBe("@kerala · Peakhour can't read Instagram accounts yet · not used yet");
    expect(m).not.toMatch(/read \d|ago/);
  });
  it("a suggestion has no reading history", () => {
    expect(metaLine(src({ status: "suggested", usageCount: 0 }), NOW)).toBe("spicetradeweekly.example");
  });
});

describe("state, role and search", () => {
  it("★names what is wrong in words", () => {
    expect(stateOf(src())).toEqual({ tone: "ok", label: "Working" });
    expect(stateOf(src({ readable: false }))).toEqual({ tone: "med", label: "Not read yet" });
    expect(stateOf(src({ fetchIssue: { kind: "network", message: "x" } }))).toEqual({ tone: "high", label: "Having trouble" });
    expect(stateOf(src({ status: "inactive", inactiveReason: "fetch_failing" }))).toEqual({ tone: "crit", label: "Stopped working" });
    expect(stateOf(src({ status: "inactive", inactiveReason: "user" }))).toEqual({ tone: "med", label: "Paused" });
    expect(stateOf(src({ status: "rejected" })).label).toBe("Turned down");
  });
  it("a row without a role is grouped by its type, a named role wins", () => {
    expect(roleOf({ type: "rss" })).toBe("news");
    expect(roleOf({ type: "website" })).toBe("own");
    expect(roleOf({ type: "website", role: "news" })).toBe("news");
    expect(roleOf({ type: "rss", role: "own" })).toBe("own");
  });
  it("search matches a name or an address, ignoring case", () => {
    expect(matchesQuery(src(), "  SPICE ")).toBe(true);
    expect(matchesQuery(src(), "tradeweekly.example")).toBe(true);
    expect(matchesQuery(src(), "kerala")).toBe(false);
    expect(matchesQuery(src(), "")).toBe(true);
  });
  it("an unknown filter in the address falls back to In use; every status lands in its own bucket", () => {
    expect(parseFilter("nope")).toBe("use");
    expect(parseFilter("paused")).toBe("paused");
    const b = bucketOf([src(), src({ _id: "2", status: "suggested" }), src({ _id: "3", status: "inactive" }), src({ _id: "4", status: "rejected" })]);
    expect(Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.length]))).toEqual({ use: 1, suggested: 1, paused: 1, turned_down: 1 });
  });
  it("match words", () => {
    expect([0.9, 0.6, 0.4].map((n) => matchWords(n).label)).toEqual(["Strong match", "Fair match", "Possible match"]);
  });
});

describe("needsYou", () => {
  const stopped = src({
    _id: "b1", displayName: "Coorg Growers' Journal", status: "inactive", inactiveReason: "fetch_failing",
    fetchIssue: { kind: "not_found", message: "404", firstSeenAt: "2026-11-24T08:00:00Z", suggestedFix: { kind: "replace_url", value: "https://coorggrowers.example/news", reason: "moved" } },
  });
  it("★a stopped source reads as drawn: what happened, since when, and the new address", () => {
    const { broken } = needsYou([stopped], NOW);
    expect(broken).toHaveLength(1);
    expect(broken[0]).toMatchObject({ title: "Coorg Growers' Journal has stopped working", paused: true, fix: { value: "https://coorggrowers.example/news" } });
    expect(broken[0]!.text).toBe("We couldn't reach it since 24 Nov, so we paused it. The site moved to a new address: coorggrowers.example/news");
  });
  it("a handle that moved says the account moved", () => {
    const x = src({ ...stopped, type: "x_handle", fetchIssue: { ...stopped.fetchIssue!, suggestedFix: { kind: "replace_handle", value: "newname", reason: "r" } } });
    expect(needsYou([x], NOW).broken[0]!.text).toContain("The account moved to @newname.");
  });
  it("a source paused by the merchant, a healthy one, and one we cannot read at all are not broken; an active one with an open issue is", () => {
    expect(isBroken(src({ status: "inactive", inactiveReason: "user" }))).toBe(false);
    expect(isBroken(src())).toBe(false);
    expect(isBroken(src({ readable: false, fetchIssue: { kind: "other", message: "x" } }))).toBe(false);
    expect(isBroken(src({ fetchIssue: { kind: "network", message: "slow" } }))).toBe(true);
  });
  it("suggestions come best match first, after the broken ones", () => {
    const a = src({ _id: "a", status: "suggested", trustScore: 0.55, displayName: "A" });
    const b = src({ _id: "b", status: "suggested", trustScore: 0.8, displayName: "B" });
    expect(needsYou([a, stopped, b], NOW).suggested.map((s) => s._id)).toEqual(["b", "a"]);
  });
});

describe("usedMost", () => {
  it("★the busiest five, scaled to the busiest, with the total; a rejected or unused source is left out", () => {
    const rows = [9, 5, 4, 3, 1, 1].map((n, i) => src({ _id: String(i), displayName: `S${i}`, usageCount: n }));
    rows.push(src({ _id: "r", displayName: "R", status: "rejected", usageCount: 50 }), src({ _id: "z", displayName: "Z", usageCount: 0 }));
    const m = usedMost(rows);
    expect(m.bars.map((b) => [b.name, b.n, b.pct])).toEqual([["S0", 9, 100], ["S1", 5, 56], ["S2", 4, 44], ["S3", 3, 33], ["S4", 1, 11]]);
    expect(m.total).toBe(23);
  });
  it("nothing used gives no bars", () => {
    expect(usedMost([src({ usageCount: 0 })])).toMatchObject({ bars: [], total: 0 });
  });
});
