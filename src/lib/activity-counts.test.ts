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
