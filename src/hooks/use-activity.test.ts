import { describe, expect, it } from "vitest";
import type { ActivityEntryWire, ActivityPageWire } from "@/lib/api/console-home";
import { activityNote, mapActivity } from "./use-activity";

const e = (id: string): ActivityEntryWire => ({ id, kind: "job", pillar: "studio", title: id, href: null, at: "2026-12-01T09:30:00.000Z", outcome: "done" });
const page = (ids: string[], over: Partial<ActivityPageWire> = {}): ActivityPageWire => ({ entries: ids.map(e), nextCursor: null, days: 28, failedSources: [], generatedAt: "2026-12-01T10:00:00.000Z", ...over });

describe("mapActivity", () => {
  it("a failed read is an error, never an empty list", () => {
    expect(mapActivity(undefined, true)).toMatchObject({ status: "error", entries: [] });
  });
  it("no pages yet is loading; an answered empty window is ok and empty", () => {
    expect(mapActivity(undefined, false).status).toBe("loading");
    expect(mapActivity([page([])], false)).toMatchObject({ status: "ok", entries: [], hasMore: false });
  });
  it("lists a row seen on two pages once, and has more while a cursor is given", () => {
    const m = mapActivity([page(["a", "b"], { nextCursor: "x" }), page(["b", "c"], { nextCursor: "y" })], false);
    expect(m.entries.map((x) => x.id)).toEqual(["a", "b", "c"]);
    expect(m.hasMore).toBe(true);
  });
});

describe("activityNote", () => {
  it("names a source the api could not read, so a missing row never looks calm", () => {
    expect(activityNote([page([], { failedSources: ["job"] })])).toBe("Some of this could not be read: finished and failed jobs.");
    expect(activityNote([page([])])).toBeUndefined();
  });
});
