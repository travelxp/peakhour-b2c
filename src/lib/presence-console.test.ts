import { describe, expect, it } from "vitest";
import { diffRows, insightsDaysToAsk, isWaiting, ratingBuckets, requestChip, reviewCounts, reviewMatches, starsLabel, windowTotals, chartRows } from "@/lib/presence-console";
import type { InsightDay } from "@/lib/presence-panels";

const day = (date: string, v: number | null): InsightDay => ({ date, calls: v, directions: v, websiteClicks: v, messagingClicks: null, bookings: null, views: v });
const NOW = new Date("2026-12-05T10:00:00Z");

function series(from: string, n: number, v: number): InsightDay[] {
  const t = Date.parse(`${from}T00:00:00Z`);
  return Array.from({ length: n }, (_, i) => day(new Date(t + i * 86_400_000).toISOString().slice(0, 10), v));
}

describe("window totals", () => {
  it("sums the window and the one before, and gives no prior when there is no history", () => {
    // 7 days ending yesterday (28 Nov..4 Dec) at 10, and the 7 before (21..27 Nov) at 5
    const s = [...series("2026-11-21", 7, 5), ...series("2026-11-28", 7, 10)];
    const t = windowTotals(s, 7, NOW, ["views"]);
    expect(t.views).toEqual({ current: 70, prior: 35 });
    const none = windowTotals(series("2026-11-28", 7, 10), 7, NOW, ["views"]);
    expect(none.views).toEqual({ current: 70, prior: null });
  });
  it("is null, never 0, when the network sent nothing", () => {
    expect(windowTotals([], 7, NOW, ["calls"]).calls).toEqual({ current: null, prior: null });
    expect(windowTotals(series("2026-11-28", 7, 3).map((d) => ({ ...d, bookings: null })), 7, NOW, ["bookings"]).bookings.current).toBeNull();
  });
  it("asks for two windows of history, capped at the api's 90 days", () => {
    expect(insightsDaysToAsk(28, true)).toBe(56);
    expect(insightsDaysToAsk(28, false)).toBe(28);
    expect(insightsDaysToAsk(90, true)).toBe(90);
  });
  it("aligns the prior window day by day for the chart", () => {
    const s = [...series("2026-11-21", 7, 5), ...series("2026-11-28", 7, 10)];
    const rows = chartRows(s, "views", 7, NOW, true);
    expect(rows).toHaveLength(7);
    expect(rows[0]).toEqual({ date: "2026-11-28", value: 10, prior: 5 });
    expect(chartRows(s, "views", 7, NOW, false)[0]).toEqual({ date: "2026-11-28", value: 10 });
  });
});

describe("request chips", () => {
  const next = { kind: "none" } as const;
  it("puts what needs the merchant first, then sent, applied and not now", () => {
    expect(requestChip({ stage: "awaiting_approval", next: { kind: "decide" } })).toBe("waiting");
    expect(requestChip({ stage: "failed", next: { kind: "redo", label: "Make the change again" } })).toBe("waiting");
    expect(requestChip({ stage: "under_review", next })).toBe("sent");
    expect(requestChip({ stage: "approved_waiting", next })).toBe("sent");
    expect(requestChip({ stage: "live", next })).toBe("applied");
    expect(requestChip({ stage: "declined", next })).toBe("notnow");
    expect(requestChip({ stage: "expired", next })).toBe("notnow");
  });
  it("shows the before and after of an hours change row by row", () => {
    const rows = diffRows("name", "Old", "New");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ now: "Old", next: "New" });
    expect(diffRows("name", undefined, "New")[0]!.now).toBe("Nothing set");
  });
});

describe("google review queue", () => {
  const mk = (id: string, rating: number | undefined, published?: string, status = "queued") =>
    ({ _id: id, source: "google_business", status, createdAt: "2026-12-01T00:00:00Z", review: { rating, ...(published ? { replyPublished: published } : {}) } }) as Parameters<typeof reviewMatches>[1];
  const items = [mk("a", 2), mk("b", 5, "Thanks!"), mk("c", 3, undefined, "resolved"), mk("d", undefined)];
  it("waits on the review with no reply that is not closed", () => {
    expect(items.filter(isWaiting).map((i) => i._id)).toEqual(["a", "d"]);
  });
  it("counts each chip and filters by it", () => {
    expect(reviewCounts(items)).toEqual({ waiting: 2, replied: 1, low: 2, all: 4 });
    expect(items.filter((i) => reviewMatches("low", i)).map((i) => i._id)).toEqual(["a", "c"]);
  });
  it("buckets stars over the reviews given and leaves out an unrated review", () => {
    const b = ratingBuckets(items);
    expect(b.find((x) => x.stars === 5)?.count).toBe(1);
    expect(b.reduce((n, x) => n + x.count, 0)).toBe(3);
  });
  it("says a missing rating in words", () => {
    expect(starsLabel(2)).toBe("2 of 5");
    expect(starsLabel(undefined)).toBe("no rating");
  });
});
