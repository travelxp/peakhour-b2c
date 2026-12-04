import { describe, expect, it } from "vitest";
import { allRows, chipCounts, decidedIn, visibleRows } from "./content-needs-ok";

const item = (source: string, id: string, title = id) => ({ source, id, title, why: "", href: "/x" }) as never;
const group = (source: string, items: unknown[], count = items.length) => ({ source, label: source, items, count, failed: false }) as never;

describe("needs your OK", () => {
  it("counts only the kinds decided here in All", () => {
    const c = chipCounts([group("ideas", [item("ideas", "1")]), group("repurposed", [item("repurposed", "2")]), group("studio_shortlist", [item("studio_shortlist", "3")])]);
    expect(c).toMatchObject({ all: 2, drafts: 1, reuse: 1, elsewhere: 1 });
  });
  it("puts rows decided elsewhere last and says where", () => {
    const rows = visibleRows([item("studio_shortlist", "s"), item("ideas", "d")], "all", "");
    expect(rows.map((r) => r.id)).toEqual(["d", "s"]);
    expect(decidedIn("studio_shortlist" as never)).toBe("Studio");
    expect(decidedIn("ideas" as never)).toBeNull();
  });
  it("searches titles and merges loaded pages without duplicates", () => {
    const rows = allRows([group("ideas", [item("ideas", "1", "Spring")])], [item("ideas", "1", "Spring"), item("ideas", "2", "Autumn")]);
    expect(rows).toHaveLength(2);
    expect(visibleRows(rows, "all", "autumn").map((r) => r.id)).toEqual(["2"]);
  });
});
