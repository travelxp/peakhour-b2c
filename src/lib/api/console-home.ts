/**
 * The Console Home adapter over the four peakhour-api reads that replaced the b2c's own merging (Console redesign phase 3, lane a1):
 *  - GET /v1/needs-you   (CB-2) one answer for "what is waiting on you", with the Inbox, Leads and Google review queue counts;
 *  - GET /v1/work-log    (CB-3) one typed feed of what Peakhour did, paged by a cursor;
 *  - GET /v1/home/tiles         the Sales split (store, ads, posts) and the Leads tile, each with the prior window;
 *  - GET /v1/home/setup-checks  what the Setup card cannot read from the connections (a test lead delivered).
 * Wire types mirror the api's services (`needs-you.ts`, `work-log.ts`, `home-tiles.ts`). A part the api cannot supply is `null` with a
 * reason; this module never turns one into 0.
 */

import { api } from "@/lib/api";

export type WirePillar = "content" | "studio" | "growth" | "commerce" | "presence" | "inbox" | "leads" | "website" | "account";

export interface NeedsYouItemWire {
  id: string;
  pillar: WirePillar;
  kind: "decision" | "fix";
  title: string;
  meta?: string;
  href: string;
  verb: string;
  /** ISO time it started waiting, or null when its source does not say. */
  since: string | null;
  /** A grouped row ("5 posts need a fix on Instagram"): how many things it stands for, and their ids. Absent on an older api. */
  count?: number;
  ids?: string[];
  atLeast?: boolean;
}

/** One Home row per pillar (api row NQ): "Content · 3", up to three titles, "and N more". Absent on an older api. */
export interface NeedsYouGroupWire {
  pillar: WirePillar;
  count: number;
  titles: string[];
  more: number;
  href: string;
  verb: string;
  since: string | null;
  atLeast?: boolean;
}

export interface AlsoWaitingWire {
  inbox: number | null;
  leads: number | null;
  comments: number | null;
  googleReviews: number | null;
}

export interface NeedsYouWire {
  total: number | null;
  byPillar: Partial<Record<WirePillar, NeedsYouItemWire[]>>;
  groups?: NeedsYouGroupWire[];
  alsoWaiting: AlsoWaitingWire;
  /** Rows on Content › Needs your OK (the queue's own total), when the api sends it. */
  needsOkCount?: number;
  alsoWaitingReasons: Partial<Record<keyof AlsoWaitingWire, string>>;
  alsoWaitingAtLeast: Partial<Record<keyof AlsoWaitingWire, true>>;
  sources: { summary: boolean; attention: boolean; needsOk: boolean };
  generatedAt: string;
}

export const getNeedsYou = () => api.get<NeedsYouWire>("/v1/needs-you");

export type WorkLogKindWire = "job" | "ledger" | "published" | "drafted" | "lead" | "resolved" | "review_reply" | "action" | "scheduled" | "review_ask" | "plan_change" | "presence_change";

export interface WorkLogEntryWire {
  id: string;
  kind: WorkLogKindWire;
  pillar: WirePillar;
  title: string;
  meta?: string;
  href: string | null;
  linkLabel?: string;
  at: string;
  outcome: "done" | "failed";
  /** A collapsed row ("Checked your sources · 12 times today"): the runs it stands for. */
  count?: number;
}

export interface WorkLogSummaryRowWire {
  id: string;
  /** The newest item behind the row, with its own link (published posts). */
  latest?: { title: string; href: string; at: string };
  pillar: WirePillar;
  title: string;
  meta?: string;
  count: number;
  href: string | null;
  linkLabel?: string;
  outcome: "done" | "failed";
}

export interface WorkLogSummaryWire {
  rows: WorkLogSummaryRowWire[];
  days: number;
  failedSources: WorkLogKindWire[];
  generatedAt: string;
}

/** Home's "What Peakhour did": one row per verb and pillar over the window (the api groups; nothing is merged here). */
export const getWorkLogSummary = (days: number, opts: { pillar?: WirePillar; author?: "peakhour" | "all" } = {}) =>
  api.get<WorkLogSummaryWire>("/v1/work-log", { mode: "summary", days: String(days), ...(opts.pillar ? { pillar: opts.pillar } : {}), ...(opts.author ? { author: opts.author } : {}) });

export interface WorkLogPageWire {
  entries: WorkLogEntryWire[];
  nextCursor: string | null;
  days: number;
  failedSources: WorkLogKindWire[];
  generatedAt: string;
}

export function getWorkLog(args: { pillar?: WirePillar; days?: number; limit?: number; cursor?: string } = {}) {
  const params: Record<string, string> = {};
  if (args.pillar) params.pillar = args.pillar;
  if (args.days) params.days = String(args.days);
  if (args.limit) params.limit = String(args.limit);
  if (args.cursor) params.cursor = args.cursor;
  return api.get<WorkLogPageWire>("/v1/work-log", params);
}

// ── Activity (view=activity) ────────────────────────────────────────────────────────────────────

export type ActivityStatusWire = "done" | "failed" | "cancelled";
export type ActivityByWire = "peakhour" | "person";
export type JobFailureCauseWire = "peaks" | "busy" | "connection" | "timeout" | "notfound" | "invalid" | "ours";

export interface ActivityFailureWire {
  what: string;
  cause: JobFailureCauseWire;
  fix: { kind: "reconnect" | "add_peaks" | "open" | "none"; href: string | null };
  retry: { state: "available" | "running" | "finished" | "unavailable"; jobId?: string; startedAt?: string };
}

export interface ActivityEntryWire extends Omit<WorkLogEntryWire, "outcome"> {
  outcome: ActivityStatusWire;
  by?: ActivityByWire;
  byName?: string;
  stoppedByName?: string;
  /** Peaks actually charged (nearest 5). 0 = free or not charged. Absent = not known. */
  peaks?: number;
  jobId?: string;
  failure?: ActivityFailureWire;
}

export interface ActivityPageWire {
  entries: ActivityEntryWire[];
  nextCursor: string | null;
  days: number;
  failedSources: WorkLogKindWire[];
  generatedAt: string;
}

export interface UpkeepSummaryWire {
  total: number;
  rows: Array<{ kind: string; title: string; meta: string; count: number; href: string | null }>;
  days: number;
  generatedAt: string;
}

export interface ActivityQuery {
  pillar?: WirePillar;
  status?: ActivityStatusWire;
  by?: ActivityByWire;
  days?: number;
}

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

export interface SalesFigureWire {
  valueMinor: number;
  orders: number;
}

export interface SalesPartWire {
  now: SalesFigureWire | null;
  prev: SalesFigureWire | null;
  reason: string | null;
  prevReason: string | null;
  atLeast?: boolean;
}

export interface HomeTilesWire {
  windowDays: number;
  window: { from: string; to: string };
  prior: { from: string; to: string };
  currency: string | null;
  sales: {
    store: SalesPartWire;
    ads: SalesPartWire & {
      decidedThrough: string;
      /** The local days Growth's figure covers (`to` exclusive): not the store window. */
      window?: { from: string; to: string };
      /** The plan's currency the figure is in; it can differ from the store's. */
      currency?: string;
    };
    posts: SalesPartWire;
  };
  leads: { now: number; prev: number };
  /** Home V2 additions (absent on an older api). */
  orders?: { now: number | null; prev: number | null };
  avgOrderMinor?: { now: number | null; prev: number | null };
  /** Daily, oldest first, `windowDays` entries ending today; `sales` and `orders` are null when there is no readable store. */
  series?: { sales: number[] | null; orders: number[] | null; leads: number[] };
  postViews?: { now: number | null; prev: number | null; series: number[] | null; measuredPosts: number; /** More posts than Results reads: the number is "at least". */ cut?: boolean; reason: string | null };
  generatedAt: string;
}

export const getHomeTiles = (days: number) => api.get<HomeTilesWire>("/v1/home/tiles", { days: String(days) });

export interface SetupChecksWire {
  testLeadDelivered: boolean;
  testLeadAt: string | null;
}

export const getSetupChecks = () => api.get<SetupChecksWire>("/v1/home/setup-checks");
