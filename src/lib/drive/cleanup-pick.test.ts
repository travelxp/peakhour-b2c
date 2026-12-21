import { describe, expect, it } from "vitest";
import type { CleanupKind } from "@/lib/api/media";
import { cleanupTotals } from "./copy";
import { gatherIds, needsList, pruneUnticked, readGroups } from "./cleanup-pick";
import { fileWhere, movedLine } from "./tab-copy";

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
    expect(r.more).toBe(true);
    const cut = await gatherIds(groups, chosen, off(), pager(), 1);
    expect(cut.ids).toEqual(["a"]);
    expect(cut.seen.size).toBe(0);
    expect(cut.more).toBe(true);
  });

  it("knows from the listing whether more is left: exactly the cap is not more, and a rest of turned-off files is not more", async () => {
    expect((await gatherIds(groups, chosen, off(), pager(), 5)).more).toBe(false);
    expect((await gatherIds(groups, chosen, off(), pager(), 4)).more).toBe(true);
    // 3 to move, cap 3, the two files after them are turned off: nothing more to move
    const tail = await gatherIds(groups, chosen, off(["d", "unused_90d", 1], ["e", "unused_90d", 1]), pager(), 3);
    expect(tail.ids).toEqual(["a", "b", "c"]);
    expect(tail.more).toBe(false);
  });

  it("reads each named group to its end, and a group with no files left as empty", async () => {
    const seen = await readGroups(groups, new Set<CleanupKind>(["duplicate_content_hash", "orphan_generated"]), pager());
    expect([...seen.get("duplicate_content_hash")!]).toEqual(["a", "b", "c"]);
    expect([...(seen.get("orphan_generated") ?? [])]).toEqual([]);
    // an unticked file that left the group is forgotten against that read
    const kept = pruneUnticked(off(["b", "duplicate_content_hash", 1], ["moved", "duplicate_content_hash", 1]), seen);
    expect([...kept.keys()]).toEqual(["b"]);
  });

  it("reports held copies apart from skipped and in-use files", () => {
    const t = movedLine({ deletedCount: 4, freedBytes: 0, blocked: 0, skipped: 0, held: 2, remaining: 0, more: false });
    expect(t.text).toContain("2 copies were left because the file they copy is in the Trash or moving with them.");
    expect(t.text).not.toContain("no longer");
    expect(t.text).not.toContain("in use");
    expect(t.kind).toBe("partial");
    expect(movedLine({ deletedCount: 0, freedBytes: 0, blocked: 0, held: 1, remaining: 0, more: false }).text).toContain("1 copy was left");
  });

  it("uses the list path only when a turned-off file is in a group that is being moved", () => {
    expect(needsList(off(), chosen)).toBe(false);
    expect(needsList(off(["b", "duplicate_content_hash", 1]), chosen)).toBe(true);
    // a file off in a group the person turned off, or in big files, changes nothing for the move
    expect(needsList(off(["b", "duplicate_content_hash", 1]), new Set<CleanupKind>(["unused_90d"]))).toBe(false);
  });

  it("reports files no longer in the clean up neutrally, apart from files in use now", () => {
    const t = movedLine({ deletedCount: 3, freedBytes: 0, blocked: 0, skipped: 2, remaining: 0, more: false }).text;
    expect(t).toContain("2 files were no longer in this clean up.");
    expect(t).not.toContain("in use");
    const u = movedLine({ deletedCount: 3, freedBytes: 0, blocked: 1, skipped: 0, remaining: 0, more: false }).text;
    expect(u).toContain("1 file was left because it is in use now.");
    expect(u).not.toContain("no longer");
    expect(movedLine({ deletedCount: 0, freedBytes: 0, blocked: 0, skipped: 1, remaining: 0, more: false })).toMatchObject({ kind: "none" });
    // more comes from the listing, not a count
    expect(movedLine({ deletedCount: 1000, freedBytes: 0, blocked: 0, skipped: 0, remaining: 0, more: true }).text).toContain("There are more files to move.");
    expect(movedLine({ deletedCount: 5, freedBytes: 0, blocked: 0, skipped: 0, remaining: 0, more: false }).kind).toBe("done");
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
