import { describe, expect, it } from "vitest";
import { chipCounts, countWord, type CountCell } from "./activity-counts";

const cells: CountCell[] = [
  { pillar: "content", status: "done", by: "peakhour", n: 40 },
  { pillar: "content", status: "done", by: "person", n: 20 },
  { pillar: "content", status: "failed", by: "peakhour", n: 4 },
  { pillar: "inbox", status: "done", by: "peakhour", n: 30 },
  { pillar: "studio", status: "cancelled", by: "person", n: 1 },
];
const none = { pillar: "all", status: "any", by: "anyone" } as const;

describe("chip counts", () => {
  it("with nothing pressed, each chip counts its own slice and All is the lot (running jobs are counted by the page)", () => {
    const c = chipCounts(cells, [{ pillar: "studio", by: "person" }], none);
    expect(c.pillar).toMatchObject({ all: 96, content: 64, inbox: 30, studio: 2 });
    expect(c.status).toMatchObject({ any: 96, done: 90, failed: 4, cancelled: 1, running: 1 });
    expect(c.by).toMatchObject({ anyone: 96, peakhour: 74, person: 22 });
  });
  it("is faceted: a chip counts what pressing it lists given the OTHER groups, never its own group", () => {
    const c = chipCounts(cells, [], { pillar: "content", status: "done", by: "anyone" });
    // pillar chips follow status + by, not the pillar pressed
    expect(c.pillar).toMatchObject({ all: 90, content: 60, inbox: 30 });
    // status chips follow pillar + by, not the status pressed
    expect(c.status).toMatchObject({ any: 64, done: 60, failed: 4, cancelled: 0 });
    // by chips follow pillar + status
    expect(c.by).toMatchObject({ anyone: 60, peakhour: 40, person: 20 });
  });
  it("a Running filter leaves only what runs now", () => {
    const c = chipCounts(cells, [{ pillar: "content", by: "peakhour" }, { pillar: "studio", by: "person" }], { ...none, status: "running" });
    expect(c.pillar).toMatchObject({ all: 2, content: 1, studio: 1, inbox: 0 });
    expect(c.by).toMatchObject({ anyone: 2, peakhour: 1, person: 1 });
  });
  it("a running job with no known pillar counts under All only", () => {
    const c = chipCounts([], [{ by: "peakhour" }], none);
    expect(c.pillar.all).toBe(1);
    expect(c.pillar.content).toBeUndefined();
  });
});

describe("countWord", () => {
  it("groups thousands and says 'at least' with a plus when the api could not count everything", () => {
    expect(countWord(1860, false)).toBe("1,860");
    expect(countWord(1860, true)).toBe("1,860+");
    expect(countWord(undefined, false)).toBeUndefined();
  });
});

import { chipWords, includesApi, uniqueRunning } from "./activity-counts";

const api = { cells: cells, partial: true };
const sel0 = { pillar: "all", status: "any", by: "anyone" } as const;

describe("a running job counts once", () => {
  it("by its id, and not at all when the list already holds it as finished", () => {
    const jobs = [{ _id: "a" }, { _id: "a" }, { _id: "b" }, { _id: "c" }];
    expect(uniqueRunning(jobs, new Set(["c"])).map((j) => j._id)).toEqual(["a", "b"]);
  });
  it("so a job both polled as running and counted as finished is in the chips once", () => {
    const one = [{ pillar: "studio", status: "done", by: "person", n: 1 }] as const;
    const twice = chipWords({ cells: [...one], partial: false }, [{ _id: "j1", pillar: "studio", by: "person" }], sel0, false);
    expect(twice.pillar.studio).toBe("2");
    const once = chipWords({ cells: [...one], partial: false, recentJobIds: ["j1"] }, [{ _id: "j1", pillar: "studio", by: "person" }], sel0, false);
    expect(once.pillar.studio).toBe("1");
  });
});

describe("a complete answer, a zero, and the counts' own recent jobs", () => {
  it("drops a running card the COUNTS answer already holds as finished (not whatever the filtered list happens to hold)", () => {
    const one = [{ pillar: "studio", status: "done", by: "person", n: 1 }] as const;
    const words = (ids: string[]) => chipWords({ cells: [...one], partial: false, recentJobIds: ids }, [{ _id: "j1", pillar: "studio", by: "person" }, { _id: "j2", pillar: "studio", by: "person" }], sel0, false);
    expect(words(["j1"]).pillar.studio).toBe("2");
    expect(words([]).pillar.studio).toBe("3");
  });
  it("a complete answer shows every pillar at 0, a partial one invents none", () => {
    const done = chipWords({ cells: [{ pillar: "content", status: "done", by: "peakhour", n: 3 }], partial: false }, [], sel0, false);
    expect(done.pillar).toMatchObject({ all: "3", content: "3", inbox: "0", growth: "0", commerce: "0", presence: "0", studio: "0" });
    const part = chipWords({ cells: [{ pillar: "content", status: "done", by: "peakhour", n: 3 }], partial: true }, [], sel0, false);
    expect(part.pillar.inbox).toBeUndefined();
  });
  it("never adds a + to a 0", () => {
    expect(countWord(0, true)).toBe("0");
    expect(countWord(1, true)).toBe("1+");
    const w = chipWords({ cells: [{ pillar: "content", status: "done", by: "peakhour", n: 3 }], partial: true }, [], sel0, false);
    expect(w.status.failed).toBe("0");
    expect(w.by.person).toBe("0");
  });
});

describe("the + on a chip", () => {
  it("shows only where the number includes the api's partial counts: never under the Running filter, never on the Running chip", () => {
    const run = [{ _id: "r1", pillar: "content", by: "peakhour" as const }];
    const finished = chipWords(api, run, sel0, false);
    expect(finished.pillar.content).toBe("65+");
    expect(finished.status.done).toBe("90+");
    expect(finished.status.running).toBe("1");
    expect(finished.by.person).toMatch(/\+$/);
    const underRunning = chipWords(api, run, { ...sel0, status: "running" }, false);
    expect(underRunning.pillar.content).toBe("1");
    expect(underRunning.by.peakhour).toBe("1");
    expect(Object.values(underRunning.pillar).some((w) => w.endsWith("+"))).toBe(false);
    expect(Object.values(underRunning.by).some((w) => w.endsWith("+"))).toBe(false);
  });
  it("a complete api answer shows no + anywhere", () => {
    const words = chipWords({ cells, partial: false }, [], sel0, false);
    expect(Object.values({ ...words.pillar, ...words.status, ...words.by }).some((w) => w.endsWith("+"))).toBe(false);
  });
  it("includesApi: the Running chip is exact, every other number reads the api unless the Running filter is on", () => {
    expect(includesApi("status", "running", sel0)).toBe(false);
    expect(includesApi("status", "done", sel0)).toBe(true);
    expect(includesApi("pillar", "content", sel0)).toBe(true);
    expect(includesApi("pillar", "content", { ...sel0, status: "running" })).toBe(false);
    expect(includesApi("by", "person", { ...sel0, status: "running" })).toBe(false);
  });
});

describe("with a search typed, or nothing read yet", () => {
  it("no chip carries a number while a search is typed (they would promise rows the search takes away), nor before the api answers", () => {
    expect(chipWords(api, [], sel0, true)).toEqual({ pillar: {}, status: {}, by: {} });
    expect(chipWords(undefined, [], sel0, false)).toEqual({ pillar: {}, status: {}, by: {} });
  });
  it("Any and Anyone carry none, All does", () => {
    const w = chipWords(api, [], sel0, false);
    expect(w.pillar.all).toBeDefined();
    expect(w.status.any).toBeUndefined();
    expect(w.by.anyone).toBeUndefined();
  });
});
