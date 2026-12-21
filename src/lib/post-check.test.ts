import { describe, expect, it } from "vitest";
import { BAND_WORD, CHECK_MIN_CHARS, REWRITE_ACTIONS, TONES, changeLine, checkChannelOf, fixesOf, outcomeOf } from "./post-check";
import type { PostCheckResult } from "@/lib/api/content";

const result = (suggestions: string[]): PostCheckResult => ({ platform: "linkedin", score: 60, band: "fair", parts: [], suggestions, chars: 100, maxChars: 3000 });

describe("which channels are checked", () => {
  it("every text channel Create writes, and no blog", () => {
    for (const c of ["linkedin", "instagram", "facebook", "x", "threads"]) expect(checkChannelOf(c)).toBe(c);
    for (const c of ["wordpress", "shopify", "tiktok", ""]) expect(checkChannelOf(c)).toBeNull();
  });
  it("the words for a band, and the length a post needs before it is checked", () => {
    expect(BAND_WORD).toEqual({ strong: "Strong", fair: "Fair", weak: "Needs work" });
    expect(CHECK_MIN_CHARS).toBe(20);
  });
});

describe("the four rewrites", () => {
  it("Improve, Shorten, Expand and Change tone map to the api's ops; only Improve needs the points the check found", () => {
    expect(REWRITE_ACTIONS.map((a) => [a.label, a.op, a.needsFixes])).toEqual([
      ["Improve", "improve", true],
      ["Shorten", "shorten", false],
      ["Expand", "lengthen", false],
      ["Change tone", "tone", false],
    ]);
  });
  it("the tone picker offers the api's four presets", () => {
    expect(TONES.map((t) => t.key)).toEqual(["punchier", "warmer", "formal", "storytelling"]);
  });
  it("Improve is sent at most five of the check's points, none when there is no check", () => {
    expect(fixesOf(undefined)).toEqual([]);
    expect(fixesOf(result(["a", "b", "c", "d", "e", "f", "g"]))).toEqual(["a", "b", "c", "d", "e"]);
  });
});

describe("outcomeOf: what a rewrite that came back does to the box", () => {
  it("replaces the box only when it still holds what was sent", () => {
    expect(outcomeOf("old text", "old text", "new text")).toBe("apply");
  });
  it("never overwrites words typed while it ran: it is offered, not applied", () => {
    expect(outcomeOf("old text", "old text, and more I typed", "new text")).toBe("stale");
  });
  it("a rewrite that is the words already there changes nothing and says so", () => {
    expect(outcomeOf("old text", "old text", "  old text ")).toBe("same");
  });
});

describe("changeLine", () => {
  it("shows the change in numbers, so a rewrite is never taken on trust", () => {
    expect(changeLine("a".repeat(400), "a".repeat(260))).toBe("400 to 260 characters (35% shorter)");
    expect(changeLine("a".repeat(100), "a".repeat(140))).toBe("100 to 140 characters (40% longer)");
    expect(changeLine("", "abc")).toBe("3 characters");
  });
});

describe("outcomeOf: a rewrite equal to what was sent", () => {
  it("is 'same' even when the box moved on, so it is never offered as a change", () => {
    expect(outcomeOf("old words", "old words and more typing", "old words")).toBe("same");
    expect(outcomeOf("old words", "old words", "old words ")).toBe("same");
    expect(outcomeOf("old words", "old words and more typing", "new words")).toBe("stale");
    expect(outcomeOf("old words", "old words", "new words")).toBe("apply");
  });
});
