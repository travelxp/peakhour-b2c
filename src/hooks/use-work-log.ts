"use client";

import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { getWorkLog, getWorkLogSummary, type WorkLogEntryWire, type WorkLogSummaryWire, type WorkLogKindWire, type WorkLogPageWire } from "@/lib/api/console-home";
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
  /** The page window: `days` (a custom range counts back from today, up to 90 days) and, when the business zone is known, `from`, the first day, so the api cuts the same days. */
  window: { days: number; from?: string };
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
  scheduled: "posts Peakhour scheduled by itself",
  review_ask: "review requests",
  plan_change: "budget changes",
  presence_change: "listing changes",
  support_look: "when Peakhour support looked",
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
    queryKey: [...workLogKey(business?._id, pillar, days), window.from ?? ""],
    queryFn: ({ pageParam }) => getWorkLog({ pillar, days, ...(window.from ? { from: window.from } : {}), limit: WORK_LOG_PAGE, ...(pageParam ? { cursor: pageParam } : {}) }),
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

/** Pure: the api's summary rows as Home's rows (one per verb and pillar). Exported for tests. */
export function mapWorkLogSummary(data: WorkLogSummaryWire | WorkLogPageWire | undefined, failed: boolean): Pick<WorkLog, "rows" | "status" | "note"> {
  if (failed) return { rows: [], status: "error" };
  if (!data) return { rows: [], status: "loading" };
  if (!Array.isArray((data as Partial<WorkLogSummaryWire>).rows)) {
    // An older api ignores `mode=summary` and answers the per-item feed: list that, and if it is not that either, say it could not be read (never throw).
    const feed = data as Partial<WorkLogPageWire>;
    return Array.isArray(feed.entries) ? { ...mapWorkLog([feed as WorkLogPageWire], false) } : { rows: [], status: "error" };
  }
  data = data as WorkLogSummaryWire;
  return {
    rows: data.rows.map((r) => ({ id: r.id, title: r.title, meta: PILLAR_WORD[r.pillar], ...(r.href ? { href: r.href, linkLabel: r.linkLabel } : {}) })),
    status: "ok",
    note: failedSourcesNote([data]),
  };
}

const PILLAR_WORD: Record<Pillar, string> = { content: "Content", studio: "Studio", growth: "Growth", commerce: "Commerce", presence: "Presence", inbox: "Inbox", leads: "Leads", website: "Website", account: "Account" };

export const workLogSummaryKey = (businessId: string | undefined, days: number, pillar?: string, author?: string, from?: string) => ["work-log-summary", businessId ?? "none", days, pillar ?? "all", author ?? "all", from ?? ""] as const;

/** Home's "What Peakhour did": ONE row per verb and pillar over the window ("Published 18 posts on 4 channels"). Activity keeps `useWorkLog`. */
export function useWorkLogSummary({ window, pillar, author }: { window: { days: number; from?: string }; pillar?: Pillar; author?: "peakhour" | "all" }): Pick<WorkLog, "rows" | "status" | "note" | "refetch"> & { raw: WorkLogSummaryWire | undefined } {
  const { business } = useAuth();
  const days = Math.min(Math.max(Math.floor(window.days), 1), 90);
  const q = useQuery({ queryKey: workLogSummaryKey(business?._id, days, pillar, author, window.from), queryFn: () => getWorkLogSummary(days, { pillar, author, ...(window.from ? { from: window.from } : {}) }), enabled: Boolean(business?._id), staleTime: 30_000 });
  return { ...mapWorkLogSummary(q.data, q.isError && !q.data), raw: q.data && Array.isArray((q.data as Partial<WorkLogSummaryWire>).rows) ? (q.data as WorkLogSummaryWire) : undefined, refetch: () => void q.refetch() };
}
