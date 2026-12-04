"use client";

import { useHomeSummary, type ActivityMetric, type HomeSummary } from "@/hooks/use-home-summary";
import { useHomeWork, type HomeWork } from "@/hooks/use-home-work";
import { useJobs, type Job } from "@/hooks/use-jobs";
import type { Pillar } from "@/hooks/use-needs-you";
import type { WorkLogRow } from "@/components/console/work-log";

/**
 * "What Peakhour did" as one feed of verb sentences, for Home (all pillars) and every pillar home (filtered).
 *
 * SOURCES TODAY (api row CB-3 wants one activity endpoint):
 *  - GET /v1/home/work?days=N: counts per metric over the window (published, drafted, leads captured, conversations resolved, reviews replied,
 *    actions executed). Counts only, NOT per pillar, so it serves the unfiltered feed.
 *  - GET /v1/home/summary `activity`: counts per pillar and metric, but only for the last `windowHours` (overnight), so a pillar-filtered feed
 *    is limited to that and `note` says so. It is the only per-pillar source.
 *  - GET /v1/jobs?status=recent: jobs finished or failed in the last 24 hours (no pillar on a job), shown only in the unfiltered feed.
 * MISSING: a per-pillar count over an arbitrary window; per-item rows ("Published the Cardamom story post") with links; spend lines.
 */

export interface UseWorkLogArgs {
  /** Filter to one pillar. Pillars with no activity source (studio, leads, website, account) return no rows. */
  pillar?: Pillar;
  /** The page window; only `days` is read. */
  window: { days: number };
}

export interface WorkLog {
  rows: WorkLogRow[];
  status: "ok" | "error" | "loading";
  /** Set when the feed covers a shorter span than the window ("last 24 hours only"). */
  note?: string;
  refetch: () => void;
}

const PILLAR_TO_SUMMARY: Partial<Record<Pillar, string>> = { content: "content", growth: "growth", commerce: "commerce", presence: "presence", inbox: "support" };

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** The sentence for one metric count: starts with a verb, never a bare number. */
export function metricSentence(metric: ActivityMetric, n: number): string {
  switch (metric) {
    case "published": return `Published ${plural(n, "post", "posts")}`;
    case "drafted": return `Drafted ${plural(n, "item", "items")}`;
    case "leads_captured": return `Captured ${plural(n, "lead", "leads")}`;
    case "conversations_resolved": return `Resolved ${plural(n, "conversation", "conversations")}`;
    case "reviews_replied": return `Replied to ${plural(n, "review", "reviews")}`;
    case "actions_executed": return `Changed ${plural(n, "thing", "things")}`;
  }
}

const ORDER: ActivityMetric[] = ["published", "drafted", "reviews_replied", "conversations_resolved", "leads_captured", "actions_executed"];

/** Pure: build rows from the sources. Exported for tests. */
export function buildWorkLog(i: { pillar?: Pillar; work?: HomeWork; summary?: HomeSummary; jobs?: Job[] }): { rows: WorkLogRow[]; note?: string } {
  const rows: WorkLogRow[] = [];
  let note: string | undefined;
  if (i.pillar) {
    const key = PILLAR_TO_SUMMARY[i.pillar];
    if (key && i.summary) {
      note = `Covers the last ${i.summary.activity.windowHours} hours only.`;
      const byMetric = new Map<ActivityMetric, number>();
      for (const p of i.summary.activity.pillars) if (p.pillar === key) byMetric.set(p.metric, (byMetric.get(p.metric) ?? 0) + p.count);
      for (const m of ORDER) {
        const n = byMetric.get(m) ?? 0;
        if (n > 0) rows.push({ id: `summary:${key}:${m}`, title: metricSentence(m, n) });
      }
    }
    return { rows, note };
  }
  if (i.work) {
    for (const m of ORDER) {
      const n = i.work.totals[m] ?? 0;
      if (n > 0) rows.push({ id: `work:${m}`, title: metricSentence(m, n) });
    }
  }
  for (const j of i.jobs ?? []) {
    if (j.status === "done") rows.push({ id: `job:${j._id}`, title: `Finished ${j.displayName ?? j.kind}`, meta: j.displayHint, href: "/dashboard/activity", linkLabel: "Open" });
    if (j.status === "failed") rows.push({ id: `job:${j._id}`, title: `Could not finish ${j.displayName ?? j.kind}`, meta: j.displayHint, href: "/dashboard/activity", linkLabel: "See what failed" });
  }
  return { rows };
}

/** See the file comment. A failed source is `status: "error"`, never an empty feed (rule E1). */
export function useWorkLog({ pillar, window }: UseWorkLogArgs): WorkLog {
  const summary = useHomeSummary();
  const work = useHomeWork(Math.min(Math.max(window.days, 1), 90));
  const jobs = useJobs("recent");
  const perPillar = !!pillar;
  const failed = perPillar ? summary.isError : work.isError;
  const pending = perPillar ? !summary.data && !summary.isError : !work.data && !work.isError;
  const built = buildWorkLog({ pillar, work: work.data, summary: summary.data, jobs: jobs.data?.rows });
  // The unfiltered feed also lists finished and failed jobs: when that read fails, say so rather than drop "Could not finish X" lines silently (E1).
  const jobsUnread = !perPillar && jobs.isError;
  return {
    ...built,
    note: built.note ?? (jobsUnread ? "Failed jobs could not be read." : undefined),
    status: failed ? "error" : pending ? "loading" : "ok",
    refetch: () => {
      void summary.refetch();
      void work.refetch();
      void jobs.refetch();
    },
  };
}
