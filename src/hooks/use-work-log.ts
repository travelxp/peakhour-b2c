"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { getWorkLog, type WorkLogEntryWire, type WorkLogKindWire, type WorkLogPageWire } from "@/lib/api/console-home";
import type { Pillar } from "@/hooks/use-needs-you";
import type { WorkLogRow } from "@/components/console/work-log";
import { useAuth } from "@/providers/auth-provider";

/**
 * "What Peakhour did" as one feed of verb sentences, for Home (all pillars), every pillar home (filtered) and Activity.
 *
 * SOURCE: GET /v1/work-log (api row CB-3): the activity ledger, finished and failed jobs, and one row per thing Peakhour did in each
 * pillar (a post published, a draft written, a lead captured, a conversation resolved, a Google review answered, a store change), merged
 * newest first and paged by a cursor. The api words every row and links it; this hook maps and pages, it composes nothing.
 *
 * RULES: a failed read is `status: "error"`, never an empty feed (E1). A source the api could not read is named in `note`, so a
 * feed missing its failed jobs says so rather than looking calm.
 */

export interface UseWorkLogArgs {
  /** Filter to one pillar. */
  pillar?: Pillar;
  /** The page window; only `days` is read (a custom range counts back from today, up to 90 days). */
  window: { days: number };
}

export interface WorkLog {
  rows: WorkLogRow[];
  status: "ok" | "error" | "loading";
  /** Set when a source of the feed could not be read ("Failed jobs could not be read."). */
  note?: string;
  /** More rows exist than are listed. */
  hasMore: boolean;
  loadMore: () => void;
  loadingMore: boolean;
  refetch: () => void;
}

/** Rows per page: Home and the pillar homes show one page; Activity pages on. */
export const WORK_LOG_PAGE = 25;

const SOURCE_WORDS: Record<WorkLogKindWire, string> = {
  job: "finished and failed jobs",
  ledger: "requests from your team",
  published: "published posts",
  drafted: "drafts",
  lead: "captured leads",
  resolved: "resolved conversations and answered reviews",
  review_reply: "answered reviews",
  action: "store changes",
};

export function rowOf(e: WorkLogEntryWire): WorkLogRow {
  return { id: e.id, title: e.title, ...(e.meta ? { meta: e.meta } : {}), ...(e.href ? { href: e.href, linkLabel: e.linkLabel } : {}) };
}

/** "Some of this could not be read: finished and failed jobs." Empty when every source answered. Exported for tests. */
export function failedSourcesNote(pages: readonly Pick<WorkLogPageWire, "failedSources">[]): string | undefined {
  const failed = [...new Set(pages.flatMap((p) => p.failedSources))];
  return failed.length === 0 ? undefined : `Some of this could not be read: ${failed.map((k) => SOURCE_WORDS[k] ?? k).join(", ")}.`;
}

/** Pure: the pages the api sent as the hook's rows (a row seen on two pages is listed once). Exported for tests. */
export function mapWorkLog(pages: readonly WorkLogPageWire[] | undefined, failed: boolean): Pick<WorkLog, "rows" | "status" | "note" | "hasMore"> {
  if (failed) return { rows: [], status: "error", hasMore: false };
  if (!pages) return { rows: [], status: "loading", hasMore: false };
  const seen = new Set<string>();
  const rows: WorkLogRow[] = [];
  for (const p of pages) {
    for (const e of p.entries) {
      if (seen.has(e.id)) continue;
      seen.add(e.id);
      rows.push(rowOf(e));
    }
  }
  return { rows, status: "ok", note: failedSourcesNote(pages), hasMore: pages[pages.length - 1]?.nextCursor != null };
}

export const workLogKey = (businessId: string | undefined, pillar: Pillar | undefined, days: number) => ["work-log", businessId ?? "none", pillar ?? "all", days] as const;

/** See the file comment. */
export function useWorkLog({ pillar, window }: UseWorkLogArgs): WorkLog {
  const { business } = useAuth();
  const days = Math.min(Math.max(Math.floor(window.days), 1), 90);
  const q = useInfiniteQuery({
    queryKey: workLogKey(business?._id, pillar, days),
    queryFn: ({ pageParam }) => getWorkLog({ pillar, days, limit: WORK_LOG_PAGE, ...(pageParam ? { cursor: pageParam } : {}) }),
    initialPageParam: "",
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: Boolean(business?._id),
    staleTime: 30_000,
  });
  return {
    ...mapWorkLog(q.data?.pages, q.isError && !q.data),
    loadMore: () => void q.fetchNextPage(),
    loadingMore: q.isFetchingNextPage,
    refetch: () => void q.refetch(),
  };
}
