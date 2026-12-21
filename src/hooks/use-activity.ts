"use client";

import { useEffect, useRef } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { getActivity, getPeaksSpent, getUpkeep } from "@/lib/api/activity-wire";
import type { ActivityEntryWire, ActivityPageWire, ActivityQuery, WorkLogKindWire } from "@/lib/api/console-home";
import type { Job } from "@/hooks/use-jobs";
import { useAuth } from "@/providers/auth-provider";

/**
 * Activity's "What happened": GET /v1/work-log?view=activity. The api cuts it (only work with an openable result, repeats grouped, who, status,
 * the Peaks actually charged, failures with their fix); this hook only pages and maps. A failed read is `error`, never an empty list.
 */
export const ACTIVITY_PAGE = 25;

const SOURCE_WORDS: Partial<Record<WorkLogKindWire, string>> = {
  job: "finished and failed work",
  published: "published posts",
  scheduled: "posts Peakhour scheduled by itself",
  drafted: "drafts",
  lead: "captured leads",
  resolved: "answered conversations",
  review_reply: "answered reviews",
  action: "store changes",
  review_ask: "review requests",
  plan_change: "budget changes",
  presence_change: "listing changes",
};

/** "Some of this could not be read: published posts." Empty when every source answered. Exported for tests. */
export function activityNote(pages: readonly Pick<ActivityPageWire, "failedSources">[]): string | undefined {
  const failed = [...new Set(pages.flatMap((p) => p.failedSources))];
  return failed.length === 0 ? undefined : `Some of this could not be read: ${failed.map((k) => SOURCE_WORDS[k] ?? k).join(", ")}.`;
}

/** Pure: the pages as one list (an entry seen on two pages is listed once). Exported for tests. */
export function mapActivity(pages: readonly ActivityPageWire[] | undefined, failed: boolean): { entries: ActivityEntryWire[]; status: "ok" | "error" | "loading"; note?: string; hasMore: boolean } {
  if (failed) return { entries: [], status: "error", hasMore: false };
  if (!pages) return { entries: [], status: "loading", hasMore: false };
  const seen = new Set<string>();
  const entries: ActivityEntryWire[] = [];
  for (const p of pages) {
    for (const e of p.entries) {
      if (seen.has(e.id)) continue;
      seen.add(e.id);
      entries.push(e);
    }
  }
  return { entries, status: "ok", note: activityNote(pages), hasMore: pages[pages.length - 1]?.nextCursor != null };
}

export const activityKey = (businessId: string | undefined, q: ActivityQuery) => ["activity", businessId ?? "none", q.pillar ?? "all", q.status ?? "any", q.by ?? "anyone", q.days ?? 28] as const;

export function useActivity(q: ActivityQuery, enabled = true) {
  const { business } = useAuth();
  const days = Math.min(Math.max(Math.floor(q.days ?? 28), 1), 90);
  const query = useInfiniteQuery({
    queryKey: activityKey(business?._id, { ...q, days }),
    queryFn: ({ pageParam }) => getActivity({ ...q, days, limit: ACTIVITY_PAGE, ...(pageParam ? { cursor: pageParam } : {}) }),
    initialPageParam: "",
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: enabled && Boolean(business?._id),
    staleTime: 30_000,
  });
  return {
    ...mapActivity(query.data?.pages, query.isError && !query.data),
    loadMore: () => void query.fetchNextPage(),
    loadingMore: query.isFetchingNextPage,
    refetch: () => void query.refetch(),
  };
}

/** "Behind the scenes": loaded only when the group is opened (`enabled`). */
export function useUpkeep(days: number, enabled: boolean) {
  const { business } = useAuth();
  const d = Math.min(Math.max(Math.floor(days), 1), 90);
  return useQuery({ queryKey: ["activity", business?._id ?? "none", "upkeep", d], queryFn: () => getUpkeep(d), enabled: enabled && Boolean(business?._id), staleTime: 60_000 });
}

/** "Peaks spent": this business's jobs only (the Peaks history is org-wide, so it is not used). */
export function usePeaksSpent(days: number) {
  const { business } = useAuth();
  const d = Math.min(Math.max(Math.floor(days), 1), 90);
  return useQuery({ queryKey: ["activity", business?._id ?? "none", "peaks", d], queryFn: () => getPeaksSpent(d), enabled: Boolean(business?._id), staleTime: 60_000 });
}

/** When a job that was running is no longer running, What happened reloads by itself (the finished item shows at the top without a refresh). */
export function useRefreshWhenJobsEnd(running: readonly Pick<Job, "_id">[]): void {
  const qc = useQueryClient();
  const before = useRef<Set<string>>(new Set());
  const key = running.map((j) => j._id).sort().join(",");
  useEffect(() => {
    const now = new Set(key ? key.split(",") : []);
    const ended = [...before.current].some((id) => !now.has(id));
    before.current = now;
    if (ended) void qc.invalidateQueries({ queryKey: ["activity"] });
  }, [key, qc]);
}
