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

import { QueryClient } from "@tanstack/react-query";
import { ApiError } from "@/lib/api";
import { groupGone, msUntilShift, refreshActivityLists } from "./use-activity";

describe("when the window moves", () => {
  it("a group the api answers 404 for is 'gone' (a fact to say), any other failure is not", () => {
    expect(groupGone(new ApiError("NOT_FOUND", "x", 404))).toBe(true);
    expect(groupGone(new ApiError("SERVER", "x", 500))).toBe(false);
    expect(groupGone(new Error("network"))).toBe(false);
  });
  it("reloads the list, counts and tiles but NOT the open groups (their own answer would only ask again, forever)", async () => {
    const qc = new QueryClient();
    for (const key of [["activity", "b1", "all", "any", "anyone", 28], ["activity", "b1", "counts", 28], ["activity", "b1", "peaks", 28], ["activity", "b1", "group", "resolved_day:2026-12-01:peakhour", 28], ["jobs", "active"]]) qc.setQueryData(key, 1);
    await refreshActivityLists(qc);
    const stale = (key: unknown[]) => qc.getQueryState(key)!.isInvalidated;
    expect(stale(["activity", "b1", "all", "any", "anyone", 28])).toBe(true);
    expect(stale(["activity", "b1", "counts", 28])).toBe(true);
    expect(stale(["activity", "b1", "peaks", 28])).toBe(true);
    expect(stale(["activity", "b1", "group", "resolved_day:2026-12-01:peakhour", 28])).toBe(false);
    expect(stale(["jobs", "active"])).toBe(false);
  });
  it("waits exactly until the api's own shift time (the business's midnight), never negative, and nothing for a time it was not given", () => {
    const at = "2026-12-21T18:30:00.000Z";
    expect(msUntilShift(at, Date.parse("2026-12-21T18:29:00.000Z"))).toBe(60_000);
    expect(msUntilShift(at, Date.parse("2026-12-21T19:00:00.000Z"))).toBe(0);
    expect(msUntilShift(undefined, 0)).toBeNull();
    expect(msUntilShift("soon", 0)).toBeNull();
  });
});
