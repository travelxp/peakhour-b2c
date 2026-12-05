import { describe, expect, it } from "vitest";
import { failedSourcesNote, mapWorkLog, rowOf } from "./use-work-log";
import type { WorkLogEntryWire, WorkLogPageWire } from "@/lib/api/console-home";

const entry = (id: string, over: Partial<WorkLogEntryWire> = {}): WorkLogEntryWire => ({ id, kind: "published", pillar: "content", title: `Published ${id}`, href: "/dashboard/content/x", linkLabel: "Open", at: "2026-12-04T10:00:00Z", outcome: "done", ...over });
const page = (entries: WorkLogEntryWire[], over: Partial<WorkLogPageWire> = {}): WorkLogPageWire => ({ entries, nextCursor: null, days: 30, failedSources: [], generatedAt: "2026-12-05T00:00:00Z", ...over });

describe("rowOf", () => {
  it("keeps the api's sentence and link, and drops what is absent", () => {
    expect(rowOf(entry("a", { meta: "x" }))).toEqual({ id: "a", title: "Published a", meta: "x", href: "/dashboard/content/x", linkLabel: "Open" });
    expect(rowOf(entry("b", { href: null }))).toEqual({ id: "b", title: "Published b" });
  });
});

describe("mapWorkLog", () => {
  it("loading before an answer, error on a failed read (never an empty feed)", () => {
    expect(mapWorkLog(undefined, false).status).toBe("loading");
    expect(mapWorkLog(undefined, true)).toMatchObject({ status: "error", rows: [] });
    expect(mapWorkLog([page([entry("a")])], true).status).toBe("error");
  });

  it("flattens the pages in order and lists a row seen on two pages once", () => {
    const r = mapWorkLog([page([entry("a"), entry("b")], { nextCursor: "c" }), page([entry("b"), entry("c")])], false);
    expect(r.rows.map((x) => x.id)).toEqual(["a", "b", "c"]);
    expect(r.status).toBe("ok");
  });

  it("hasMore follows the last page's cursor", () => {
    expect(mapWorkLog([page([entry("a")], { nextCursor: "n" })], false).hasMore).toBe(true);
    expect(mapWorkLog([page([entry("a")])], false).hasMore).toBe(false);
  });

  it("an empty answer is an empty feed with status ok (nothing to show, not an error)", () => {
    expect(mapWorkLog([page([])], false)).toMatchObject({ rows: [], status: "ok" });
  });
});

describe("failedSourcesNote", () => {
  it("names each source that could not be read, once", () => {
    expect(failedSourcesNote([page([]), page([], { failedSources: ["job", "lead"] }), page([], { failedSources: ["job"] })])).toBe("Some of this could not be read: finished and failed jobs, captured leads.");
  });
  it("is silent when every source answered", () => {
    expect(failedSourcesNote([page([])])).toBeUndefined();
    expect(mapWorkLog([page([entry("a")], { failedSources: ["action"] })], false).note).toMatch(/store changes/);
  });
});
