import { describe, expect, it } from "vitest";
import { agreeLabel, approveWhen, expiryLabel, paragraphs, planTimes, publicLine, shortDate, sourceLine, timesProblem } from "./news-view";

const ZONE = "Asia/Kolkata";
const NOW = new Date("2026-12-01T05:00:00.000Z"); // 10:30 in Kochi
const ch = (channel: string, hoursAhead: number | null) => ({ channel, at: null, suggestedAt: hoursAhead === null ? null : new Date(NOW.getTime() + hoursAhead * 3_600_000).toISOString() });
const base = { now: NOW, zone: ZONE, mode: "best", pick: "", overrides: {}, spread: "best" } as const;

describe("planTimes", () => {
  const two = [ch("linkedin", 24), ch("x", 5)];
  it("best time, best spread: each at its own suggested time", () => {
    expect(planTimes({ ...base, channels: two }).map((t) => t.at)).toEqual([two[0]!.suggestedAt, two[1]!.suggestedAt]);
  });
  it("all at once uses the earliest for every channel; in turn spaces them an hour apart from the earliest, in best-time order", () => {
    const same = planTimes({ ...base, channels: two, spread: "same" });
    expect(new Set(same.map((t) => t.at))).toEqual(new Set([two[1]!.suggestedAt]));
    const turn = planTimes({ ...base, channels: two, spread: "turn" });
    expect(turn.find((t) => t.channel === "x")!.at).toBe(two[1]!.suggestedAt);
    expect(new Date(turn.find((t) => t.channel === "linkedin")!.at!).getTime() - new Date(two[1]!.suggestedAt!).getTime()).toBe(3_600_000);
  });
  it("a channel with no suggested time has none, and the spread then offers none for the others (never a guess)", () => {
    const out = planTimes({ ...base, channels: [ch("linkedin", 24), ch("x", null)], spread: "same" });
    expect(out.map((t) => t.at)).toEqual([null, null]);
  });
  it("a picked day and time is the anchor on the business's clock; in turn adds an hour per channel", () => {
    const out = planTimes({ ...base, channels: two, mode: "pick", pick: "2026-12-04T09:30", spread: "turn" });
    expect(out[0]!.at).toBe("2026-12-04T04:00:00.000Z");
    expect(out[1]!.at).toBe("2026-12-04T05:00:00.000Z");
  });
  it("a time typed for one channel wins", () => {
    const out = planTimes({ ...base, channels: two, overrides: { x: "2026-12-05T18:00" } });
    expect(out.find((t) => t.channel === "x")!.at).toBe("2026-12-05T12:30:00.000Z");
    expect(out.find((t) => t.channel === "linkedin")!.at).toBe(two[0]!.suggestedAt);
  });
});

describe("timesProblem", () => {
  it("names a picked time that has passed, or that is after the day the post stops being useful", () => {
    expect(timesProblem({ ...base, mode: "pick", pick: "2026-11-30T09:00", overrides: {} }, null)).toMatch(/already passed/);
    expect(timesProblem({ ...base, mode: "pick", pick: "2026-12-20T09:00", overrides: {} }, "2026-12-08T10:00:00.000Z")).toMatch(/stops being useful/);
    expect(timesProblem({ ...base, mode: "best", pick: "", overrides: { x: "2026-11-30T09:00" } }, null)).toMatch(/already passed/);
    expect(timesProblem({ ...base, mode: "pick", pick: "2026-12-04T09:00", overrides: {} }, null)).toBeNull();
  });
});

describe("words", () => {
  it("expiry names the weekday; the agree pill needs two sources; the source line drops what is missing", () => {
    expect(expiryLabel("2026-12-04T10:00:00.000Z", ZONE)).toBe("Waiting for your OK · expires Fri");
    expect(agreeLabel(3)).toBe("3 sources agree");
    expect(agreeLabel(1)).toBeNull();
    expect(sourceLine({ headline: "Early start", publishedAt: "2026-11-28T06:00:00.000Z" }, ZONE)).toBe("“Early start” · 28 Nov");
    expect(sourceLine({ headline: null, publishedAt: null }, ZONE)).toBe("");
    expect(shortDate("not a date", ZONE)).toBe("");
  });
  it("paragraphs split on blank lines", () => {
    expect(paragraphs("One.\n\nTwo\nstill two.\n\n\n  \nThree.")).toEqual(["One.", "Two\nstill two.", "Three."]);
  });
  it("the approve label and the public line", () => {
    const t = planTimes({ ...base, channels: [ch("linkedin", 24)] });
    expect(approveWhen(t, ZONE, NOW)).toMatch(/Tomorrow, \d/);
    expect(approveWhen([{ at: null }], ZONE, NOW)).toBe("");
    expect(publicLine(["LinkedIn"], false)).toBe("It will be posted in public on LinkedIn exactly as you see it above.");
    expect(publicLine(["LinkedIn", "X"], true)).toMatch(/reminder on LinkedIn and X/);
    expect(publicLine([], false)).toBe("Choose a channel to post on.");
  });
});
