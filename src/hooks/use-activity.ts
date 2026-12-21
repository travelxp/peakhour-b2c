"use client";

import { useEffect, useRef } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/lib/api";
import { getActivity, getActivityCounts, getGroupDetail, getPeaksSpent, getUpkeep } from "@/lib/api/activity-wire";
import type { ActivityEntryWire, ActivityPageWire, ActivityQuery } from "@/lib/api/console-home";
import type { Job } from "@/hooks/use-jobs";
import { failedSourcesNote } from "@/hooks/use-work-log";
import { useAuth } from "@/providers/auth-provider";

/**
 * Activity's "What happened": GET /v1/work-log?view=activity. The api cuts it (only work with an openable result, repeats grouped, who, status,
 * the Peaks actually charged, failures with their fix); this hook only pages and maps. A failed read is `error`, never an empty list.
 */
export const ACTIVITY_PAGE = 25;

/** "Some of this could not be read: published posts." Empty when every source answered. The words are the work log's (one map for every page that reads it). Exported for tests. */
export function activityNote(pages: readonly Pick<ActivityPageWire, "failedSources">[]): string | undefined {
  return failedSourcesNote(pages);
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
    /** Loading the NEXT page failed: the list stays, and says so (never a silent end of the list). */
    loadMoreFailed: query.isFetchNextPageError,
    refetch: () => void query.refetch(),
  };
}

/** "Behind the scenes": loaded only when the group is opened (`enabled`). */
export function useUpkeep(days: number, enabled: boolean) {
  const { business } = useAuth();
  const d = Math.min(Math.max(Math.floor(days), 1), 90);
  return useQuery({ queryKey: ["activity", business?._id ?? "none", "upkeep", d], queryFn: () => getUpkeep(d), enabled: enabled && Boolean(business?._id), staleTime: 60_000 });
}

/** "Peaks spent": this business's share of the Peaks ledger, after refunds. */
export function usePeaksSpent(days: number) {
  const { business } = useAuth();
  const d = Math.min(Math.max(Math.floor(days), 1), 90);
  return useQuery({ queryKey: ["activity", business?._id ?? "none", "peaks", d], queryFn: () => getPeaksSpent(d), enabled: Boolean(business?._id), staleTime: 60_000 });
}

/** The numbers on the filter chips. A failed read just leaves the chips without numbers (the list itself still works). */
export function useActivityCounts(days: number) {
  const { business } = useAuth();
  const d = Math.min(Math.max(Math.floor(days), 1), 90);
  return useQuery({ queryKey: ["activity", business?._id ?? "none", "counts", d], queryFn: () => getActivityCounts(d), enabled: Boolean(business?._id), staleTime: 15_000 });
}

/** What is inside a grouped row, read only when it is opened. */
/** The api answers 404 for a day that is no longer in the window (or was never a grouped row): not a failure to retry, a fact to say. */
export const groupGone = (e: unknown): boolean => e instanceof ApiError && e.status === 404;

/** Reload the list, the counts and the tiles, but not the open groups (their own answer would only ask again). */
export function refreshActivityLists(qc: ReturnType<typeof useQueryClient>): Promise<void> {
  return qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === "activity" && q.queryKey[2] !== "group" });
}

/** The next local midnight after `now`, in ms from `now` (plus a second, so the new day has begun). */
export function msToNextLocalDay(now: Date): number {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
  return Math.max(1_000, next.getTime() - now.getTime());
}

/** When the day turns, the window moves a day: reload the list and counts so nothing shown is for a day that has left it. */
export function useRefreshOnNewDay(): void {
  const qc = useQueryClient();
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const arm = (): void => {
      t = setTimeout(() => {
        void refreshActivityLists(qc);
        arm();
      }, msToNextLocalDay(new Date()));
    };
    arm();
    return () => clearTimeout(t);
  }, [qc]);
}

export function useGroupDetail(id: string, days: number, enabled: boolean) {
  const { business } = useAuth();
  const d = Math.min(Math.max(Math.floor(days), 1), 90);
  return useQuery({ queryKey: ["activity", business?._id ?? "none", "group", id, d], queryFn: () => getGroupDetail(id, d), retry: (n, e) => !groupGone(e) && n < 1, enabled: enabled && Boolean(business?._id), staleTime: 60_000 });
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
