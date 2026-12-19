import { describe, expect, it } from "vitest";
import { allShopsLabel, daysNote, didRows, pickedPlace, replySpeed, replyTimeWords, shopsBehind, tileDelta, type FigureTotal } from "./presence-overview";
import { laterToastOf, laterWordOf } from "./do-next-words";

const kochi = { locationName: "locations/1", title: "Kochi" };
const blr = { locationName: "locations/2", title: "Bengaluru" };
const total = (o: Partial<FigureTotal> = {}): FigureTotal => ({ current: 244, prior: 200, days: { window: 28, current: 28, prior: 28 }, byShop: [{ ...blr, value: 62 }, { ...kochi, value: 182 }], left: [], missingDays: [], ...o });

describe("shops behind a total", () => {
  it("names each shop, the biggest first", () => expect(shopsBehind(total())).toBe("Kochi 182 · Bengaluru 62"));
  it("says nothing when one shop is behind it", () => expect(shopsBehind(total({ byShop: [{ ...kochi, value: 5 }] }))).toBe(""));
});

describe("the days note", () => {
  it("is empty when every day is counted", () => expect(daysNote(total())).toBeNull());
  it("says how many days were counted and which shop lacks the rest", () => {
    const n = daysNote(total({ days: { window: 28, current: 20, prior: 20 }, missingDays: [{ ...blr, missing: 8 }] }))!;
    expect(n).toContain("20 of 28 days");
    expect(n).toContain("Bengaluru has no figures for 8 days");
  });
  it("names a shop with no figure at all as not counted", () => expect(daysNote(total({ left: [blr] }))).toContain("Bengaluru sent no figure yet and is not counted"));
});

describe("tileDelta", () => {
  it("is absent with compare off", () => expect(tileDelta(total(), false, "vs prior 28 days")).toBeUndefined());
  it("is absent when a side has no figure (never a made-up zero)", () => expect(tileDelta(total({ current: null }), true, "vs")).toBeUndefined());
  it("is the change when compare is on", () => expect(tileDelta(total(), true, "vs prior 28 days")).toMatchObject({ value: "22%", tone: "good" }));
});

describe("words", () => {
  it("says the reply time", () => {
    expect(replyTimeWords(20_000)).toBe("under a minute");
    expect(replyTimeWords(40 * 60_000)).toBe("40 minutes");
    expect(replyTimeWords(6 * 3_600_000)).toBe("6 hours");
    expect(replyTimeWords(4 * 86_400_000)).toBe("4 days");
  });
  it("calls within a day fast and beyond three days slow", () => {
    expect(replySpeed(3_600_000).label).toBe("Fast");
    expect(replySpeed(2 * 86_400_000).label).toBe("A day or two");
    expect(replySpeed(5 * 86_400_000).label).toBe("Slow");
  });
  it("labels the all-shops choice", () => expect(allShopsLabel(3)).toBe("All 3 shops"));
});

describe("what Peakhour did", () => {
  const did = { repliesPublished: 4, repliesDrafted: 2, repliesByItself: 1, postsPublished: 1, holidayHoursPrepared: 0, spamMarked: 0, bestOutcome: null };
  it("lists only what happened", () => {
    const rows = didRows(did, 6 * 3_600_000);
    expect(rows.map((r) => r.key)).toEqual(["replies", "posts"]);
    expect(rows[0]!.title).toContain("4 review replies were published");
    expect(rows[0]!.title).toContain("1 sent by itself");
    expect(rows[0]!.detail).toBe("Median reply 6 hours");
  });
  it("is empty when nothing happened", () => expect(didRows({ ...did, repliesPublished: 0, repliesDrafted: 0, repliesByItself: 0, postsPublished: 0 }, null)).toEqual([]));
});

describe("the shop the page is about", () => {
  it("is the one asked for when the business has it", () => expect(pickedPlace("locations/2", [kochi, blr])).toBe("locations/2"));
  it("is every shop for several shops with none (or all) asked for", () => {
    expect(pickedPlace(null, [kochi, blr])).toBeUndefined();
    expect(pickedPlace("all", [kochi, blr])).toBeUndefined();
  });
  it("ignores a shop the business does not have", () => expect(pickedPlace("locations/9", [kochi, blr])).toBeUndefined());
  it("is the only shop for one shop", () => expect(pickedPlace(null, [kochi])).toBe("locations/1"));
});

describe("Later on a Presence row", () => {
  it("is 7 days, said in words", () => {
    expect(laterWordOf({ key: "a:presence:review:r1", cls: "a" })).toBe("in 7 days");
    expect(laterToastOf({ key: "s:presence:thanks", cls: "s" })).toBe("Back in 7 days.");
  });
  it("keeps its own word elsewhere", () => expect(laterWordOf({ key: "c:inbox:1", cls: "c" })).not.toBe("in 7 days"));
});

import { ignoreToastOf } from "./do-next-words";
describe("Ignore on a Presence row", () => {
  it("has its own toast, not the 'stays on its own page' one", () => {
    expect(ignoreToastOf({ key: "a:presence:review:r1", cls: "a" })).toBe("Ignored. It won't show here again.");
    expect(ignoreToastOf({ key: "a:comment:replies", cls: "a" })).toBe("Hidden here. It stays on its own page.");
    expect(ignoreToastOf({ key: "s:presence:thanks", cls: "s" })).not.toBe("Ignored.");
  });
});
