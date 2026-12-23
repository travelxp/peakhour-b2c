/**
 * Activity's requests. They live apart from console-home.ts on purpose: that module is in the chunk every dashboard route shares, and these are used by the Activity page only.
 * Types stay in console-home.ts (they cost nothing at run time).
 */
import { api } from "@/lib/api";
import type { ActivityPageWire, ActivityQuery, UpkeepSummaryWire } from "@/lib/api/console-home";

const activityParams = (q: ActivityQuery): Record<string, string> => ({
  ...(q.pillar ? { pillar: q.pillar } : {}),
  ...(q.status ? { status: q.status } : {}),
  ...(q.by ? { by: q.by } : {}),
  ...(q.days ? { days: String(q.days) } : {}),
  ...(q.from ? { from: q.from } : {}),
});

/** What happened, the Activity page's cut of the work log: one page, newest first. */
export const getActivity = (q: ActivityQuery & { limit?: number; cursor?: string }) =>
  api.get<ActivityPageWire>("/v1/work-log", { view: "activity", ...activityParams(q), ...(q.limit ? { limit: String(q.limit) } : {}), ...(q.cursor ? { cursor: q.cursor } : {}) });

/** "Behind the scenes": the routine jobs of the window, one row per kind. */
export const getUpkeep = (days: number, from?: string) => api.get<UpkeepSummaryWire>("/v1/work-log", { mode: "upkeep", days: String(days), ...(from ? { from } : {}) });

export interface PeaksSpentWire { peaks: number; days: number; partial: boolean }
/** Peaks THIS business was charged in the window, after refunds (nearest 5): everything its Peaks ledger holds, not only jobs. */
export const getPeaksSpent = (days: number, from?: string) => api.get<PeaksSpentWire>("/v1/work-log", { mode: "peaks", days: String(days), ...(from ? { from } : {}) });

export interface ActivityCountsWire {
  cells: Array<{ pillar: string; status: "done" | "failed" | "cancelled"; by: "peakhour" | "person"; n: number }>;
  days: number;
  /** The api could not count everything: the chips say "at least". */
  partial: boolean;
  /** ISO instant the window next moves (the business's own next local midnight). The page re-reads at exactly this time. */
  nextDayAt: string;
  /** Jobs that finished in the last few minutes which the cells already count: a "running" card for one of them is dropped. */
  recentJobIds: string[];
}
/** The numbers on the filter chips: the window's finished items by pillar, status and doer. */
export const getActivityCounts = (days: number, from?: string) => api.get<ActivityCountsWire>("/v1/work-log", { mode: "counts", days: String(days), ...(from ? { from } : {}) });

export interface GroupDetailWire {
  items: Array<{ id: string; title: string; at: string; href: string }>;
  total: number;
}
/** What is inside a grouped row ("Show the 14"). */
export const getGroupDetail = (id: string, days: number, from?: string) => api.get<GroupDetailWire>("/v1/work-log/group", { id, days: String(days), ...(from ? { from } : {}) });

export const ACTIVITY_CSV_PATH = "/v1/work-log/csv";
export const activityCsvQuery = (q: ActivityQuery): string => new URLSearchParams(activityParams(q)).toString();
