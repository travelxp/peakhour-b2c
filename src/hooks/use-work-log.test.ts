import { describe, expect, it } from "vitest";
import { failedSourcesNote, mapWorkLog, mapWorkLogSummary, rowOf } from "./use-work-log";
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

describe("mapWorkLogSummary (NQ)", () => {
  it("one Home row per api row, with its pillar as the detail and its link", () => {
    const r = mapWorkLogSummary({ rows: [{ id: "summary:content:published", pillar: "content", title: "Published 18 posts on 4 channels", count: 18, href: "/dashboard/content/results", linkLabel: "Results", outcome: "done" }, { id: "s2", pillar: "inbox", title: "Replied to 255 customer conversations", count: 255, href: null, outcome: "done" }], days: 28, failedSources: [], generatedAt: "x" }, false);
    expect(r.status).toBe("ok");
    expect(r.rows).toEqual([
      { id: "summary:content:published", title: "Published 18 posts on 4 channels", meta: "Content", href: "/dashboard/content/results", linkLabel: "Results" },
      { id: "s2", title: "Replied to 255 customer conversations", meta: "Inbox" },
    ]);
  });
  it("loading before an answer, error on a failed read, and names a source it could not read", () => {
    expect(mapWorkLogSummary(undefined, false).status).toBe("loading");
    expect(mapWorkLogSummary(undefined, true)).toMatchObject({ status: "error", rows: [] });
    expect(mapWorkLogSummary({ rows: [], days: 7, failedSources: ["job"], generatedAt: "x" }, false).note).toMatch(/could not be read/);
  });
});

describe("mapWorkLogSummary against an older api (NQ review)", () => {
  it("an api that ignores mode=summary answers the feed: Home lists those rows, it does not throw", () => {
    const r = mapWorkLogSummary(page([entry("a"), entry("b")]), false);
    expect(r.status).toBe("ok");
    expect(r.rows.map((x) => x.id)).toEqual(["a", "b"]);
  });
  it("an answer with neither rows nor entries is the error state, never a throw", () => {
    expect(mapWorkLogSummary({ days: 7 } as never, false)).toMatchObject({ status: "error", rows: [] });
    expect(mapWorkLogSummary({ rows: null } as never, false)).toMatchObject({ status: "error" });
  });
});
