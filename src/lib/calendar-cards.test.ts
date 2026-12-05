import { describe, expect, it } from "vitest";
import type { ScheduledItemDto } from "@/lib/scheduler/types";
import { localDay, weekGaps, weekSummary } from "./calendar-cards";

const item = (over: Partial<ScheduledItemDto>): ScheduledItemDto =>
  ({ _id: Math.random().toString(36), channel: "linkedin", status: "queued", scheduledAtUtc: "2026-12-02T09:30:00.000Z", payloadStale: false, ...over }) as ScheduledItemDto;

describe("weekSummary", () => {
  it("counts published, scheduled, failed and the ones that need a person, over the channels used", () => {
    const s = weekSummary([
      item({ status: "published" }),
      item({ status: "queued", channel: "x" }),
      item({ status: "ready", channel: "x" }),
      item({ status: "failed", channel: "facebook" }),
      item({ status: "needs_action", scheduledAtUtc: "2026-12-04T09:00:00.000Z" }),
      item({ status: "queued", payloadStale: true, scheduledAtUtc: "2026-12-03T09:00:00.000Z" }),
      item({ status: "cancelled", channel: "instagram" }),
      item({ status: "skipped", channel: "threads" }),
    ]);
    expect(s).toMatchObject({ total: 6, channels: 3, published: 1, scheduled: 3, failed: 1, needsAttention: 2, firstNeedsAt: "2026-12-03T09:00:00.000Z" });
  });
  it("is all zero with no items, and has no 'first needs' time", () => {
    expect(weekSummary([])).toEqual({ total: 0, channels: 0, published: 0, scheduled: 0, failed: 0, needsAttention: 0, firstNeedsAt: null });
  });
});

describe("weekGaps", () => {
  const tz = "Asia/Kolkata";
  it("lists the days with no post that are not over, naming the weekday", () => {
    // Mon 30 Nov .. Sun 6 Dec; today is Tue 1 Dec. 09:30 UTC is 15:00 in Kolkata, the same local day.
    const items = [item({ scheduledAtUtc: "2026-11-30T09:30:00Z" }), item({ scheduledAtUtc: "2026-12-02T09:30:00Z" }), item({ scheduledAtUtc: "2026-12-04T09:30:00Z" })];
    expect(weekGaps(items, "2026-11-30", tz, "2026-12-01").map((g) => g.weekday)).toEqual(["Tuesday", "Thursday", "Saturday", "Sunday"]);
  });
  it("a cancelled or skipped item does not fill its day, and a past day is not a gap", () => {
    const items = [item({ scheduledAtUtc: "2026-12-06T09:30:00Z", status: "cancelled" })];
    const gaps = weekGaps(items, "2026-11-30", tz, "2026-12-06");
    expect(gaps).toEqual([{ day: "2026-12-06", weekday: "Sunday" }]);
  });
  it("reads the day in the business's zone, not UTC", () => {
    // 22:00 UTC on Sunday is already Monday 03:30 in Kolkata
    expect(localDay("2026-12-06T22:00:00Z", tz)).toBe("2026-12-07");
    expect(weekGaps([item({ scheduledAtUtc: "2026-12-06T22:00:00Z" })], "2026-11-30", tz, "2026-12-06").map((g) => g.day)).toEqual(["2026-12-06"]);
  });
  it("is empty for a week that is entirely over", () => {
    expect(weekGaps([], "2026-11-23", tz, "2026-12-01")).toEqual([]);
  });
});
