import { describe, expect, it } from "vitest";
import { publishConfirmSentence, publishVerb, publishedTitle, channelProblems, confirmSentence, fitRows, schedulePrice, scheduleVerb, tickedChannels, seedChoices } from "./content-create";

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

describe("publish now words", () => {
  it("names the verb, the channels, that it is public at once, and the X cost", () => {
    expect(publishVerb(1)).toBe("Publish now to 1 channel");
    expect(publishVerb(2)).toBe("Publish now to 2 channels");
    expect(publishConfirmSentence(["Facebook", "Instagram"], null)).toBe("Facebook and Instagram. Your text goes out publicly at once, as written. It is free.");
    expect(publishConfirmSentence(["Facebook", "X"], 40)).toContain("The X post uses 40 Peaks; the rest are free.");
    expect(publishedTitle(["Facebook", "Instagram"])).toBe("Published to Facebook and Instagram.");
  });
});

describe("?channel= on Create", () => {
  it("ticks the channel a channel page sends, over the fit's pick, and ignores a key it cannot post to", () => {
    expect(seedChoices("instagram")).toEqual({ instagram: true });
    expect(tickedChannels(fitRows(["linkedin", "instagram"], [{ channel: "linkedin", recommended: true } as never]), seedChoices("instagram"))).toEqual(expect.arrayContaining(["instagram"]));
    expect(seedChoices("tiktok")).toEqual({});
    expect(seedChoices(null)).toEqual({});
    expect(seedChoices("__proto__")).toEqual({});
  });
});
