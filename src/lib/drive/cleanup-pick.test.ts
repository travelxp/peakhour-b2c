import { describe, expect, it } from "vitest";
import type { CleanupKind } from "@/lib/api/media";
import { cleanupTotals } from "./copy";
import { gatherIds, pruneUnticked } from "./cleanup-pick";
import { fileWhere } from "./tab-copy";

const GB = 1024 ** 3;
const groups = [
  { kind: "duplicate_content_hash" as const, count: 3, reclaimableBytes: 300, trashable: true },
  { kind: "unused_90d" as const, count: 2, reclaimableBytes: 200, trashable: true },
  { kind: "large_5mb_plus" as const, count: 9, reclaimableBytes: 9 * GB, trashable: false },
];
const files: Record<string, string[]> = { duplicate_content_hash: ["a", "b", "c"], unused_90d: ["d", "e"] };
/** A fake api that pages by 2, like a small page size would. */
const pager = (calls: Array<[string, string | null]> = []) => async (kind: CleanupKind, cursor: string | null) => {
  calls.push([kind, cursor]);
  const all = files[kind] ?? [];
  const from = cursor ? all.indexOf(cursor) + 1 : 0;
  const page = all.slice(from, from + 2);
  return { files: page.map((id) => ({ id })), nextCursor: from + 2 < all.length ? page[page.length - 1]! : null };
};
const off = (...ids: Array<[string, CleanupKind, number]>) => new Map(ids.map(([id, kind, bytes]) => [id, { kind, bytes }]));
const chosen = new Set<CleanupKind>(["duplicate_content_hash", "unused_90d"]);

describe("Clean up: choosing single files", () => {
  it("totals come down by each file turned off, in its own group only, and never below nothing", () => {
    expect(cleanupTotals(groups, chosen)).toEqual({ count: 5, bytes: 500 });
    expect(cleanupTotals(groups, chosen, off(["b", "duplicate_content_hash", 100]))).toEqual({ count: 4, bytes: 400 });
    // a file off in a group that is not chosen changes nothing
    expect(cleanupTotals(groups, new Set<CleanupKind>(["unused_90d"]), off(["b", "duplicate_content_hash", 100]))).toEqual({ count: 2, bytes: 200 });
    expect(cleanupTotals(groups, chosen, off(["x", "unused_90d", 999], ["y", "unused_90d", 999], ["z", "unused_90d", 999]))).toEqual({ count: 3, bytes: 300 });
  });

  it("gathers every file of every chosen group, minus the ones turned off, reading page after page", async () => {
    const calls: Array<[string, string | null]> = [];
    const r = await gatherIds(groups, chosen, off(["b", "duplicate_content_hash", 1]), pager(calls));
    expect(r.ids).toEqual(["a", "c", "d", "e"]);
    expect(calls).toEqual([["duplicate_content_hash", null], ["duplicate_content_hash", "b"], ["unused_90d", null]]);
    // large files and groups not chosen are never read
    expect(calls.some(([k]) => k === "large_5mb_plus")).toBe(false);
    const onlyOne = await gatherIds(groups, new Set<CleanupKind>(["unused_90d"]), off(["a", "duplicate_content_hash", 1]), pager());
    expect(onlyOne.ids).toEqual(["d", "e"]);
  });

  it("stops at one call's limit, and does not claim to have read a group it did not finish", async () => {
    const r = await gatherIds(groups, chosen, off(["b", "duplicate_content_hash", 1]), pager(), 2);
    expect(r.ids).toEqual(["a", "c"]);
    // the first group was read to its end; the second was not even started
    expect(r.seen.has("duplicate_content_hash")).toBe(true);
    expect(r.seen.has("unused_90d")).toBe(false);
    const cut = await gatherIds(groups, chosen, off(), pager(), 1);
    expect(cut.ids).toEqual(["a"]);
    expect(cut.seen.size).toBe(0);
  });

  it("forgets a turned-off file that is gone from a group read to its end, and keeps the rest", async () => {
    const r = await gatherIds(groups, chosen, off(), pager());
    const kept = pruneUnticked(off(["b", "duplicate_content_hash", 1], ["gone", "duplicate_content_hash", 1], ["q", "large_5mb_plus", 1]), r.seen);
    expect([...kept.keys()].sort()).toEqual(["b", "q"]);
    // a group not read to its end keeps every turned-off file
    expect([...pruneUnticked(off(["gone", "unused_90d", 1]), new Map()).keys()]).toEqual(["gone"]);
  });

  it("says where a file is used: nowhere, and for a copy which file is kept", () => {
    expect(fileWhere({ copyOf: null })).toBe("Not used anywhere");
    expect(fileWhere({ copyOf: { name: "Gold tin" } })).toBe("Not used anywhere. A copy of Gold tin, which we keep.");
    expect(fileWhere({ copyOf: { name: null } })).toContain("A copy of another file");
  });
});
