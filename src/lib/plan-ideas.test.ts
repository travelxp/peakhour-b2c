import { describe, expect, it } from "vitest";
import { comingUp, filterIdeas, fromPipeline, kindCounts } from "./plan-ideas";

const idea = (id: string, title: string, createdAt: string, source = "manual") => ({ _id: id, title, createdAt, source }) as never;

describe("plan ideas", () => {
  it("builds one open list across the stages and keeps archived ideas apart, newest first", () => {
    const { open, setAside } = fromPipeline({ brainstorm: [idea("1", "A", "2026-12-01")], planned: [idea("2", "B", "2026-12-03")], archived: [idea("3", "C", "2026-12-02")] });
    expect(open.map((i) => i.id)).toEqual(["2", "1"]);
    expect(setAside.map((i) => i.id)).toEqual(["3"]);
  });
  it("filters by kind and search, and counts", () => {
    const { open } = fromPipeline({ brainstorm: [idea("1", "Diwali sale", "2026-12-01"), idea("2", "Tips", "2026-12-02")] });
    expect(filterIdeas(open, "all", "diwali").map((i) => i.id)).toEqual(["1"]);
    expect(kindCounts(open).all).toBe(2);
  });
  it("lists holidays inside the window, nearest first, and skips cancelled ones", () => {
    const rows = comingUp(
      [
        { name: "Christmas", month: 12, dates: { "2026": "2026-12-25" } },
        { name: "New Year", month: 1, dates: { "2027": "2027-01-01" } },
        { name: "Gone", month: 12, status: "cancelled", dates: { "2026": "2026-12-10" } },
        { name: "Far", month: 6, dates: { "2026": "2026-06-01" } },
      ],
      new Date("2026-12-05T00:00:00Z"),
      60,
    );
    expect(rows.map((r) => r.name)).toEqual(["Christmas", "New Year"]);
    expect(rows[0]!.inDays).toBe(20);
  });
});
