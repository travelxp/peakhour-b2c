import { describe, expect, it } from "vitest";
import { channelProblems, confirmSentence, fitRows, schedulePrice, scheduleVerb, tickedChannels } from "./content-create";

describe("content create", () => {
  const recs = [
    { channel: "linkedin", band: "green", rationale: "fits" },
    { channel: "x", band: "amber" },
    { channel: "facebook", band: "grey" },
  ] as never;
  it("pre-ticks from the fit, and a channel with no read is not ticked", () => {
    const rows = fitRows(["linkedin", "x", "facebook", "threads"], recs);
    expect(rows.map((r) => [r.channel, r.word, r.recommended])).toEqual([["linkedin", "Strong fit", true], ["x", "Good fit", true], ["facebook", "Skip", false], ["threads", "No read yet", false]]);
    expect(tickedChannels(rows, {})).toEqual(["linkedin", "x"]);
  });
  it("lets the merchant's choice win in both directions", () => {
    const rows = fitRows(["linkedin", "facebook"], recs);
    expect(tickedChannels(rows, { linkedin: false, facebook: true })).toEqual(["facebook"]);
  });
  it("names what stops a post", () => {
    expect(channelProblems("x", "  ", [])).toEqual(["Write something to post."]);
    expect(channelProblems("x", "a".repeat(400), [])[0]).toContain("characters");
    expect(channelProblems("x", "hello", [])).toEqual([]);
  });
  it("words the schedule and its cost", () => {
    expect(scheduleVerb(1)).toBe("Schedule 1 post");
    expect(scheduleVerb(3)).toBe("Schedule 3 posts");
    expect(schedulePrice(["linkedin"], undefined)).toBe(0);
    expect(schedulePrice(["x"], 4)).toBe(4);
    expect(schedulePrice(["x"], null)).toBeNull();
    const s = confirmSentence(["linkedin", "x"], (c) => c.toUpperCase(), 4);
    expect(s).toContain("LINKEDIN and X");
    expect(s).toContain("4 Peaks");
    expect(confirmSentence(["linkedin"], (c) => c, null)).toContain("free");
  });
});
