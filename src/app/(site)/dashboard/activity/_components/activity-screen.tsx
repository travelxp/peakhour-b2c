"use client";

import { useState } from "react";
import { useBusinessZoneState } from "@/hooks/use-business-zone";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ErrorState, EmptyState, LoadingState } from "@/components/console/page-states";
import { useWindow } from "@/components/console/window-picker";
import { Button } from "@/components/ui/button";
import { useActivity, useActivityCounts, useRefreshOnNewDay, useRefreshWhenJobsEnd } from "@/hooks/use-activity";
import { useJobs } from "@/hooks/use-jobs";
import { useAuth } from "@/providers/auth-provider";
import {
  ACTIVITY_PILLARS,
  activityDays,
  BY_CHIPS,
  STATUS_CHIPS,
  filterRunning,
  groupByDay,
  isRunning,
  matchesSearch,
  parseByParam,
  parsePillarParam,
  parseStatusParam,
  type ByFilter,
  type ActivityPillar,
  type StatusFilter,
  windowFrom,
} from "@/lib/activity";
import { chipWords } from "@/lib/activity-counts";
import { ActivityTiles } from "./activity-tiles";
import { BehindTheScenes } from "./behind-the-scenes";
import { ChipGroup } from "./activity-filters";
import { HappenedRow } from "./happened-row";
import { RunningCard } from "./running-card";

/** Activity: four counts, the filters, Running now (only while something runs), What happened (grouped by day, who, status, Peaks), and Behind the scenes. */
export function ActivityScreen() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  // FIGS: the window is cut on the BUSINESS zone's days (null until the api answers: then the UTC day, and the window is recut when the zone arrives)
  const { zone: businessZone, ready: zoneReady } = useBusinessZoneState();
  const w = useWindow(businessZone);
  // A custom range in the URL falls back to a preset; every read and the header use the same clamped days.
  const days = activityDays(w);
  // FIGS (A4-21): rows start at the business-zone midnight of the day the header prints (a custom range falls back to a preset, so it sends none)
  const from = windowFrom(w, zoneReady);
  const { orgs, org } = useAuth();
  const role = orgs?.find((o) => o._id === org?._id)?.role;
  const focusJobId = params.get("jobId");
  const pillar = parsePillarParam(params.get("pillar"));
  const status = parseStatusParam(params.get("status"));
  const by = parseByParam(params.get("by"));
  const [search, setSearch] = useState("");

  const active = useJobs("active");
  const runningAll = (active.data?.rows ?? []).filter(isRunning);
  useRefreshWhenJobsEnd(runningAll.filter((j) => !j.routine));
  const running = filterRunning(runningAll, { pillar, status, by });
  // The chip numbers: the api counts what finished, this page adds what runs now. A failed read leaves the chips bare (the list still works).
  const counted = useActivityCounts(days, from);
  // the window moves when the BUSINESS's day turns: the api says exactly when
  useRefreshOnNewDay(counted.data?.nextDayAt);

  // "Running" is the card above; the list below holds what has finished, so that chip asks it for nothing.
  const log = useActivity(
    { days, ...(from ? { from } : {}), ...(pillar !== "all" ? { pillar } : {}), ...(status === "done" || status === "failed" || status === "cancelled" ? { status } : {}), ...(by !== "anyone" ? { by } : {}) },
    status !== "running",
  );

  function setParam(key: string, value: string, empty: string) {
    const q = new URLSearchParams(params.toString());
    if (value === empty) q.delete(key);
    else q.set(key, value);
    const s = q.toString();
    router.replace(`${pathname}${s ? `?${s}` : ""}`, { scroll: false });
  }

  // The numbers on the chips: none while a search is typed (they count the list without it)
  const words = chipWords(counted.data, runningAll, { pillar, status, by }, search.trim() !== "");
  const shown = log.entries.filter((e) => matchesSearch(e, search));
  const dayGroups = groupByDay(shown);
  const filtered = pillar !== "all" || status !== "any" || by !== "anyone" || search.trim() !== "";

  return (
    <div className="grid gap-4">
      <ActivityTiles days={days} from={from} />

      <div role="group" aria-label="Filter the activity" className="grid gap-2 rounded-lg border bg-card px-4 py-3">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <ChipGroup<ActivityPillar> label="Pillar" chips={ACTIVITY_PILLARS} counts={words.pillar} value={pillar} onChange={(k) => setParam("pillar", k, "all")} />
          <ChipGroup<StatusFilter> label="Status" chips={STATUS_CHIPS} counts={words.status} value={status} onChange={(k) => setParam("status", k, "any")} />
          <ChipGroup<ByFilter> label="Done by" chips={BY_CHIPS} counts={words.by} value={by} onChange={(k) => setParam("by", k, "anyone")} />
        </div>
        <input type="search" aria-label="Search the activity" placeholder="Search the activity…" value={search} onChange={(e) => setSearch(e.target.value)} className="min-w-44 rounded-lg border bg-background px-2.5 py-1.5 text-sm" />
      </div>

      {active.isError ? (
        <ErrorState what="what is running" onRetry={() => void active.refetch()} />
      ) : running.length > 0 ? (
        <RunningCard jobs={running} role={role} focusJobId={focusJobId} updatedAt={active.dataUpdatedAt || undefined} />
      ) : null}

      <section className="grid gap-1 rounded-lg border bg-card px-4 py-3.5" aria-labelledby="what-happened">
        <div className="flex flex-wrap items-baseline gap-2">
          <h2 id="what-happened" className="font-display text-[0.9375rem] font-semibold">What happened</h2>
          <span className="ml-auto text-sm text-muted-foreground">newest first · last {days} days</span>
        </div>
        {status === "running" ? (
          active.isLoading ? (
            <LoadingState shape="list" label="Loading what is running" className="[&>div]:border-0 [&>div]:p-0" />
          ) : active.isError ? (
            <ErrorState what="what is running" onRetry={() => void active.refetch()} />
          ) : <EmptyState title={running.length === 0 ? "Nothing is running right now" : "Running work is shown above"} text="Pick another status to see finished work." />
        ) : log.status === "error" ? (
          <ErrorState what="the activity" reason="Running now still updates." onRetry={log.refetch} />
        ) : log.status === "loading" ? (
          <LoadingState shape="list" label="Loading activity" className="[&>div]:border-0 [&>div]:p-0" />
        ) : log.entries.length === 0 ? (
          <EmptyState title={filtered ? "Nothing matches these filters" : "No activity in this window yet"} text={filtered ? "Try another pillar or status, or a longer time window." : "When Peakhour or your team does something, it shows here."} />
        ) : shown.length === 0 ? (
          <EmptyState title="Nothing matches this search" text={log.hasMore ? "Only what is loaded is searched. Show older to search further back." : "Try other words."} />
        ) : (
          dayGroups.map((d) => (
            <div key={d.label}>
              <h3 className="mt-2 border-b pb-1 text-sm font-semibold text-muted-foreground">{d.label}</h3>
              <ul>{d.items.map((e) => <HappenedRow key={e.id} entry={e} role={role} days={days} from={from} focused={focusJobId !== null && e.jobId === focusJobId} />)}</ul>
            </div>
          ))
        )}
        {status !== "running" && log.status === "ok" && log.note ? <p className="text-micro text-muted-foreground" role="status">{log.note}</p> : null}
        {status !== "running" && log.status === "ok" && log.loadMoreFailed ? <p className="text-micro text-muted-foreground" role="status">Older items could not be loaded. What is shown above is still right.</p> : null}
        {status !== "running" && log.status === "ok" && log.hasMore ? (
          <div className="flex justify-center pt-2">
            <Button variant="outline" size="sm" onClick={log.loadMore} disabled={log.loadingMore}>{log.loadingMore ? "Loading…" : log.loadMoreFailed ? "Try again" : "Show older"}</Button>
          </div>
        ) : null}
      </section>

      <BehindTheScenes days={days} from={from} />
    </div>
  );
}
