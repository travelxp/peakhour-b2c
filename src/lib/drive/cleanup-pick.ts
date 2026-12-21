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
}

/**
 * The explicit list to send when some files inside a chosen group were turned off: every file of every chosen group, minus the turned-off
 * ones, up to one call's limit. The groups are read page by page in the order given; reading stops once the list is full.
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
  for (const g of groups) {
    if (!g.trashable || !chosen.has(g.kind) || g.count === 0) continue;
    const here = new Set<string>();
    let cursor: string | null = null;
    let complete = false;
    while (ids.length < cap) {
      const page: Awaited<ReturnType<typeof fetchPage>> = await fetchPage(g.kind, cursor);
      for (const f of page.files) {
        here.add(f.id);
        if (!unticked.has(f.id) && ids.length < cap) ids.push(f.id);
      }
      if (!page.nextCursor) {
        complete = true;
        break;
      }
      cursor = page.nextCursor;
    }
    // A group stopped by the cap was not read to its end: keep every turned-off file of it.
    if (complete && ids.length <= cap) seen.set(g.kind, here);
    if (ids.length >= cap) break;
  }
  return { ids, seen };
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
