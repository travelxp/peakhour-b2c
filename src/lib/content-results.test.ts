import { describe, expect, it } from "vitest";
import { bestPosts, topPosts, viewsByWeek, weekStart, type PostRow } from "./content-results";
import { consolePriceOf, engagementRate, figure, inDayRange } from "./content-console";

const post = (id: string, views: number | null, at: string | null): PostRow => ({ id, channel: "linkedin", title: id, publishedAt: at, views, engagements: null });

describe("content results", () => {
  it("finds the Monday of a week", () => {
    expect(weekStart("2026-12-06")).toBe("2026-11-30");
    expect(weekStart("2026-12-07")).toBe("2026-12-07");
  });
  it("sums views by week and leaves out posts with no views or date", () => {
    const out = viewsByWeek([post("a", 10, "2026-12-01"), post("b", 5, "2026-12-03"), post("c", null, "2026-12-03"), post("d", 7, null), post("e", 2, "2026-12-08")]);
    expect(out).toEqual([{ date: "2026-11-30", value: 15 }, { date: "2026-12-07", value: 2 }]);
  });
  it("ranks the best posts by views", () => {
    expect(topPosts([post("a", 1, null), post("b", 9, null), post("c", null, null)], 2).map((p) => p.id)).toEqual(["b", "a"]);
  });
  it("prices from the rate card, and shows no figure while unknown", () => {
    expect(consolePriceOf({ state: "free" } as never)).toBe(0);
    expect(consolePriceOf({ state: "priced", peaks: 5 } as never)).toBe(5);
    expect(consolePriceOf({ state: "priced", peaks: 5, upTo: true } as never)).toEqual({ upTo: 5 });
    expect(consolePriceOf({ state: "loading" } as never)).toBeUndefined();
  });
  it("formats figures and rates", () => {
    expect(figure(1234)).toBe("1,234");
    expect(engagementRate(5, 0)).toBeNull();
    expect(inDayRange("2026-12-05T10:00:00Z", "2026-12-01", "2026-12-05")).toBe(true);
    expect(inDayRange(null, "2026-12-01", "2026-12-05")).toBe(false);
  });
});

describe("bestPosts", () => {
  const p = (id: string, views: number | null, engagements: number | null, opens: number | null = null): PostRow => ({ id, channel: "linkedin", title: id, publishedAt: "2026-11-02", views, engagements, opens });
  it("ranks by engagement, then views or opens, and drops a post with no figure at all", () => {
    expect(bestPosts([p("a", 100, 5), p("b", 10, 50), p("c", null, null), p("d", null, null, 80), p("e", 900, null)], 10).map((x) => x.id)).toEqual(["b", "a", "e", "d"]);
  });
  it("honours the limit", () => {
    expect(bestPosts([p("a", 1, 1), p("b", 2, 2), p("c", 3, 3)], 2).map((x) => x.id)).toEqual(["c", "b"]);
  });
});
