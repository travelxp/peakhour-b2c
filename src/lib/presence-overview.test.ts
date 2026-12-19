import { describe, expect, it } from "vitest";
import { approveInBatches, HOLIDAY_APPROVE_BATCH } from "./presence-edit";
import { answerScope, scopedHref, allShopsLabel, daysNote, didRows, pickedPlace, replySpeed, replyTimeWords, shopsBehind, tileDelta, type FigureTotal } from "./presence-overview";
import { laterToastOf, laterWordOf } from "./do-next-words";

const kochi = { locationName: "locations/1", title: "Kochi" };
const blr = { locationName: "locations/2", title: "Bengaluru" };
const total = (o: Partial<FigureTotal> = {}): FigureTotal => ({ current: 244, prior: 200, change: { current: 244, notCompared: [] }, through: "2026-12-14", days: { window: 28, current: 28, prior: 28 }, byShop: [{ ...blr, value: 62 }, { ...kochi, value: 182 }], left: [], missingDays: [], ...o });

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
  it("is absent when a side has no figure (never a made-up zero)", () => expect(tileDelta(total({ current: null, change: { current: null, notCompared: [] } }), true, "vs")).toBeUndefined());
  it("compares the shops that have a prior figure, not the new one", () => {
    const t = total({ current: 300, change: { current: 244, notCompared: [blr] } });
    expect(tileDelta(t, true, "vs")).toMatchObject({ value: "22%" });
    expect(daysNote(t)).toContain("Bengaluru has no figures for the window before, so it is left out of the change");
  });
  it("says the figures are in up to a date when the network has not sent the last days", () => expect(daysNote(total({ through: "2026-12-10" }), "2026-12-14")).toContain("Figures are in up to 10 Dec"));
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
  it("says whole sentences: how many were published, how they were sent, and the drafts waiting", () => {
    expect(didRows({ ...did, repliesFromSaved: 3 }, null)[0]!.title).toBe("4 review replies were published (1 sent by itself, 3 from a saved reply), 2 replies waiting for you to check");
    expect(didRows(did, null)[0]!.title).not.toContain("saved reply");
    expect(didRows({ ...did, repliesPublished: 0, repliesByItself: 0 }, null)[0]!.title).toBe("2 replies waiting for you to check");
  });
  it("never makes a row from a fragment: sent-by-itself or saved counts with nothing published say nothing", () => {
    expect(didRows({ ...did, repliesPublished: 0, repliesDrafted: 0, repliesByItself: 2, postsPublished: 0, repliesFromSaved: 2 }, null)).toEqual([]);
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
    expect(ignoreToastOf({ key: "a:presence:review:r1", cls: "a" })).toBe("Ignored for good.");
    expect(ignoreToastOf({ key: "a:comment:replies", cls: "a" })).toBe("Hidden here. It stays on its own page.");
    expect(ignoreToastOf({ key: "s:presence:thanks", cls: "s" })).not.toBe("Ignored.");
  });
});

import { doNextPollMs } from "@/hooks/use-do-next";
describe("Later on a Presence row with a date", () => {
  const now = new Date("2026-12-19T10:00:00Z");
  it("says the date when it is sooner than 7 days, else 7 days", () => {
    expect(laterWordOf({ key: "a:presence:holiday-hours", cls: "a", due: "2026-12-24T00:00:00.000Z" }, now)).toBe("before 24 Dec");
    expect(laterToastOf({ key: "a:presence:holiday-hours", cls: "a", due: "2026-12-24T00:00:00.000Z" }, now)).toBe("Back before 24 Dec.");
    expect(laterWordOf({ key: "a:presence:holiday-hours", cls: "a", due: "2027-01-24T00:00:00.000Z" }, now)).toBe("in 7 days");
    expect(laterWordOf({ key: "a:presence:review:r", cls: "a", due: null }, now)).toBe("in 7 days");
  });
  it("is not used for other rows", () => expect(laterWordOf({ key: "a:approval:x", cls: "a", due: "2026-12-20T00:00:00.000Z" }, now)).toBe("tomorrow"));
});
describe("polling", () => {
  it("the Presence list is not polled every minute (it reads every place's listing score); Home's is", () => {
    expect(doNextPollMs("presence")).toBe(false);
    expect(doNextPollMs("home")).toBe(60_000);
    expect(doNextPollMs("content")).toBe(60_000);
  });
});

import { laterBlocked } from "./do-next-words";
describe("a Presence row whose date is within the hour", () => {
  const now = new Date("2026-12-19T10:00:00Z");
  const job = (due: string) => ({ key: "a:presence:holiday-hours", cls: "a" as const, due });
  it("cannot be put off, and says Due now", () => {
    expect(laterBlocked(job("2026-12-19T10:30:00.000Z"), now)).toBe(true);
    expect(laterWordOf(job("2026-12-19T10:30:00.000Z"), now)).toBe("due now");
    expect(laterBlocked(job("2026-12-19T09:00:00.000Z"), now)).toBe(true);
    expect(laterBlocked(job("2026-12-19T12:00:00.000Z"), now)).toBe(false);
  });
  it("a date-only holiday is said as that calendar date, even where the machine is west of UTC", () => {
    const due = "2026-12-24T00:00:00.000Z";
    // what a western zone would have made of the same value: the day before
    expect(new Date(due).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "America/New_York" })).toBe("23 Dec");
    expect(laterWordOf(job(due), now)).toBe("before 24 Dec");
    expect(laterToastOf(job(due), now)).toBe("Back before 24 Dec.");
  });
});
describe("an older api that sends no `change`", () => {
  it("still renders: the tile compares current with prior and the note has no left-out shop", () => {
    const old = { current: 120, prior: 100, days: { window: 28, current: 28, prior: 28 }, byShop: [], left: [], missingDays: [] };
    expect(tileDelta(old as never, true, "vs")).toMatchObject({ value: "20%" });
    expect(daysNote(old as never)).toBeNull();
  });
});

describe("links keep the shop and the network", () => {
  it("builds the query from the scope and puts the anchor last", () => {
    expect(scopedHref("/dashboard/presence/listing", { location: "locations/2", network: "net" }, "edit-listing")).toBe("/dashboard/presence/listing?location=locations%2F2&network=net#edit-listing");
    expect(scopedHref("/dashboard/presence/reviews", {})).toBe("/dashboard/presence/reviews");
  });
  it("an answer about one shop names it; an answer about every shop names none", () => {
    const place = { locationName: "locations/2", title: "B" } as never;
    expect(answerScope({ scope: "place", places: [place], network: { key: "net", label: "N" } })).toEqual({ location: "locations/2", network: "net" });
    expect(answerScope({ scope: "all", places: [place, place], network: { key: "net", label: "N" } })).toEqual({ location: undefined, network: "net" });
  });
});

describe("a null count is a failed read, not zero", () => {
  it("leaves the failed rows out and keeps the others", () => {
    const rows = didRows({ repliesPublished: null, repliesDrafted: null, repliesByItself: null, repliesFromSaved: null, postsPublished: 3, holidayHoursPrepared: null, spamMarked: null, bestOutcome: null }, null);
    expect(rows.map((r) => r.key)).toEqual(["posts"]);
  });
});

describe("approving more places than the route takes", () => {
  const ids = Array.from({ length: 60 }, (_, i) => "c" + i);
  it("sends batches of 25 in order and merges every result", async () => {
    const sent: string[][] = [];
    const r = await approveInBatches(ids, async (b) => (sent.push(b), { results: b.map((changeId) => ({ changeId, ok: true })) }));
    expect(HOLIDAY_APPROVE_BATCH).toBe(25);
    expect(sent.map((b) => b.length)).toEqual([25, 25, 10]);
    expect(r.results).toHaveLength(60);
    expect(r.results.map((x) => x.changeId)).toEqual(ids);
  });
  it("throws when every batch failed, so the error path and retry work", async () => {
    await expect(approveInBatches(ids, async () => { throw { message: "Down", status: 500 }; })).rejects.toMatchObject({ message: "Down" });
  });
  it("throws at once on a 401 or 403, whatever the batch", async () => {
    let n = 0;
    await expect(approveInBatches(ids, async () => { n += 1; throw { message: "No", status: 403 }; })).rejects.toMatchObject({ status: 403 });
    expect(n).toBe(1);
  });
  it("a batch that fails is reported against its own places and the others still go", async () => {
    let n = 0;
    const r = await approveInBatches(ids, async (b) => {
      n += 1;
      if (n === 2) return Promise.resolve({ results: "bad" as never }).then(() => { throw { message: "Too slow" }; });
      return { results: b.map((changeId) => ({ changeId, ok: true })) };
    });
    expect(n).toBe(3);
    expect(r.results.filter((x) => x.ok)).toHaveLength(35);
    expect(r.results.filter((x) => !x.ok)).toHaveLength(25);
    expect(r.results.find((x) => !x.ok)!.message).toContain("Too slow");
  });
});
