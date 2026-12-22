import { describe, expect, it } from "vitest";
import { deltaOf } from "./tile";
import { sortRows } from "./breakdown-table";
import { activeTabKey } from "./tabs-strip";

describe("deltaOf", () => {
  it("good, bad and flat, respecting direction", () => {
    expect(deltaOf(122, 100)).toEqual({ value: "22%", tone: "good", vs: undefined });
    expect(deltaOf(96, 100, { vs: "vs prior 28 days" })).toEqual({ value: "4%", tone: "bad", vs: "vs prior 28 days" });
    expect(deltaOf(90, 100, { higherIsBetter: false })?.tone).toBe("good");
    expect(deltaOf(5, 5)?.tone).toBe("flat");
  });
  it("never invents a percentage without a usable prior", () => {
    expect(deltaOf(5, 0)).toBeUndefined();
    expect(deltaOf(5, null)).toBeUndefined();
    expect(deltaOf(undefined, 5)).toBeUndefined();
  });
  it("points mode for a count", () => {
    expect(deltaOf(20, 14, { asPoints: true })?.value).toBe("6");
    expect(deltaOf(5, 0, { asPoints: true })?.tone).toBe("good");
  });
});

describe("sortRows", () => {
  const col = { key: "n", header: "N", numeric: true };
  const rows = [{ n: 2 }, { n: null as unknown as number }, { n: 9 }, { n: 5 }];
  it("sorts both ways, nulls last, stable", () => {
    expect(sortRows(rows, col, "desc").map((r) => r.n)).toEqual([9, 5, 2, null]);
    expect(sortRows(rows, col, "asc").map((r) => r.n)).toEqual([2, 5, 9, null]);
  });
  it("★a group keeps its rows apart in BOTH directions: the second group stays below the first, each ordered inside itself", () => {
    const mixed = [{ n: 3, lead: 1 }, { n: 7, lead: 0 }, { n: 1, lead: 1 }, { n: 2, lead: 0 }];
    const grouped = { key: "n", header: "N", numeric: true, group: (r: { lead: number }) => r.lead };
    expect(sortRows(mixed, grouped, "desc").map((r) => r.n)).toEqual([7, 2, 3, 1]);
    expect(sortRows(mixed, grouped, "asc").map((r) => r.n)).toEqual([2, 7, 1, 3]);
  });
  it("sorts strings through sortValue and returns rows untouched without a column", () => {
    const named = [{ a: "b" }, { a: "a" }];
    expect(sortRows(named, { key: "a", header: "A", sortValue: (r) => r.a }, "asc").map((r) => r.a)).toEqual(["a", "b"]);
    expect(sortRows(named, undefined, "asc")).toBe(named);
  });
});

describe("activeTabKey", () => {
  const sub = [{ key: "a", label: "A", href: "/d/growth/campaigns" }, { key: "b", label: "B", href: "/d/growth/campaigns/audiences" }];
  it("picks the longest matching href", () => {
    expect(activeTabKey(sub, "/d/growth/campaigns/audiences", null)).toBe("b");
    expect(activeTabKey(sub, "/d/growth/campaigns", null)).toBe("a");
  });
  it("reads ?tab=, ignores unknown values, defaults to the first", () => {
    const q = [{ key: "x", label: "X" }, { key: "y", label: "Y" }];
    expect(activeTabKey(q, "/p", "y")).toBe("y");
    expect(activeTabKey(q, "/p", "zzz")).toBe("x");
    expect(activeTabKey(q, "/p", null)).toBe("x");
  });
});
