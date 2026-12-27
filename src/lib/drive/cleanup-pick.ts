import type { CleanupFile, CleanupGroup, CleanupKind } from "@/lib/api/media";
import type { UntickedFile } from "./copy";
import { CLEANUP_PER_CALL } from "./tab-copy";

/** Files asked for per page when gathering the ones to move (the api allows 200). */
export const GATHER_PAGE = 200;

export interface Gathered {
  /** The files to move, at most {@link CLEANUP_PER_CALL}. */
  ids: string[];
  /** Per group that was read to its end: every id still there. Lets the page forget unticked files that have gone. */
  seen: Map<CleanupKind, Set<string>>;
  /** True when the listing holds at least one more file to move than fit in this call. Read from the listing, not from a count. */
  more: boolean;
}

/**
 * The explicit list to send when some files inside a chosen group were turned off: every file of every chosen group, minus the turned-off
 * ones, up to one call's limit. The groups are read page by page in the order given. Past the limit it keeps reading only until it meets
 * one more file to move, so `more` is exact (a rest made only of turned-off files is not "more").
 */
export async function gatherIds(
  groups: ReadonlyArray<Pick<CleanupGroup, "kind" | "trashable" | "count">>,
  chosen: ReadonlySet<CleanupKind>,
  unticked: ReadonlyMap<string, UntickedFile>,
  fetchPage: (kind: CleanupKind, cursor: string | null) => Promise<{ files: Pick<CleanupFile, "id">[]; nextCursor: string | null }>,
  cap: number = CLEANUP_PER_CALL,
): Promise<Gathered> {
  const ids: string[] = [];
  const seen = new Map<CleanupKind, Set<string>>();
  let more = false;
  for (const g of groups) {
    if (!g.trashable || !chosen.has(g.kind) || g.count === 0) continue;
    const here = new Set<string>();
    let cursor: string | null = null;
    for (;;) {
      const page: Awaited<ReturnType<typeof fetchPage>> = await fetchPage(g.kind, cursor);
      for (const f of page.files) {
        here.add(f.id);
        if (unticked.has(f.id)) continue;
        if (ids.length < cap) ids.push(f.id);
        else {
          more = true;
          break;
        }
      }
      if (more) break;
      if (!page.nextCursor) {
        seen.set(g.kind, here);
        break;
      }
      cursor = page.nextCursor;
    }
    if (more) break;
  }
  return { ids, seen, more };
}

/** What the page keeps turned off after a move: only files still in a group that was read to its end, and everything in the others. */
export function pruneUnticked(unticked: ReadonlyMap<string, UntickedFile>, seen: ReadonlyMap<CleanupKind, ReadonlySet<string>>): Map<string, UntickedFile> {
  const next = new Map<string, UntickedFile>();
  for (const [id, f] of unticked) {
    const here = seen.get(f.kind);
    if (!here || here.has(id)) next.set(id, f);
  }
  return next;
}

/**
 * Every id still in each of `kinds`, read to the end. Used to drop turned-off files that have left a group (moved, put to use, trashed
 * elsewhere) so the totals never subtract a file that is no longer counted. A group with no files left reads as an empty set.
 */
export async function readGroups(
  groups: ReadonlyArray<Pick<CleanupGroup, "kind" | "count">>,
  kinds: ReadonlySet<CleanupKind>,
  fetchPage: (kind: CleanupKind, cursor: string | null) => Promise<{ files: Pick<CleanupFile, "id">[]; nextCursor: string | null }>,
): Promise<Map<CleanupKind, Set<string>>> {
  const out = new Map<CleanupKind, Set<string>>();
  for (const kind of kinds) {
    const here = new Set<string>();
    out.set(kind, here);
    if (!(groups.find((g) => g.kind === kind)?.count ?? 0)) continue;
    let cursor: string | null = null;
    do {
      const page: Awaited<ReturnType<typeof fetchPage>> = await fetchPage(kind, cursor);
      for (const f of page.files) here.add(f.id);
      cursor = page.nextCursor;
    } while (cursor);
  }
  return out;
}

/** A list of ids is needed only when a turned-off file sits in a group that is being moved; otherwise the group call moves exactly what is chosen. */
export function needsList(unticked: ReadonlyMap<string, UntickedFile>, chosen: ReadonlySet<CleanupKind>): boolean {
  for (const f of unticked.values()) if (chosen.has(f.kind)) return true;
  return false;
}
