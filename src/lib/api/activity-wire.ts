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
});

/** What happened, the Activity page's cut of the work log: one page, newest first. */
export const getActivity = (q: ActivityQuery & { limit?: number; cursor?: string }) =>
  api.get<ActivityPageWire>("/v1/work-log", { view: "activity", ...activityParams(q), ...(q.limit ? { limit: String(q.limit) } : {}), ...(q.cursor ? { cursor: q.cursor } : {}) });

/** "Behind the scenes": the routine jobs of the window, one row per kind. */
export const getUpkeep = (days: number) => api.get<UpkeepSummaryWire>("/v1/work-log", { mode: "upkeep", days: String(days) });

export interface PeaksSpentWire { peaks: number; days: number; partial: boolean }
/** Peaks charged for THIS business's jobs that finished in the window (nearest 5). */
export const getPeaksSpent = (days: number) => api.get<PeaksSpentWire>("/v1/work-log", { mode: "peaks", days: String(days) });

export const ACTIVITY_CSV_PATH = "/v1/work-log/csv";
export const activityCsvQuery = (q: ActivityQuery): string => new URLSearchParams(activityParams(q)).toString();
