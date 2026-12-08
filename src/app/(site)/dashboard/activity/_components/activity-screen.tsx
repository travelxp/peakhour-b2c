"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronDown, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { ConfirmAction } from "@/components/console/confirm-action";
import { ErrorState, EmptyState, LoadingState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { Toolbar } from "@/components/console/toolbar";
import { WindowPicker, useWindow } from "@/components/console/window-picker";
import { WorkLog } from "@/components/console/work-log";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useCancelJob, useJobDetail, useJobs, useRetryJob, type Job } from "@/hooks/use-jobs";
import { useWorkLog } from "@/hooks/use-work-log";
import { ACTIVITY_PILLARS, failedJobDetail, isRunning, jobTitle, parsePillarParam } from "@/lib/activity";
import { formatDate } from "@/lib/locale";
import { cn } from "@/lib/utils";

/** Activity (T2): Running now with a stop confirm, the Work log filtered by pillar chips, and what did not finish with a way to try again. */
export function ActivityScreen() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const focusJobId = params.get("jobId");
  const pillar = parsePillarParam(params.get("pillar"));
  const w = useWindow();

  const active = useJobs("active");
  const recent = useJobs("recent");
  const log = useWorkLog({ pillar: pillar === "all" ? undefined : pillar, window: w });
  const cancel = useCancelJob();
  const [stopping, setStopping] = useState<Job | null>(null);

  const running = (active.data?.rows ?? []).filter(isRunning);
  const failed = (recent.data?.rows ?? []).filter((j) => j.status === "failed");

  function setPillar(key: string) {
    const q = new URLSearchParams(params.toString());
    if (key === "all") q.delete("pillar");
    else q.set("pillar", key);
    const s = q.toString();
    router.replace(`${pathname}${s ? `?${s}` : ""}`, { scroll: false });
  }

  return (
    <div className="grid gap-4">
      <div className="flex justify-end"><WindowPicker /></div>

      <section className="grid gap-2 rounded-lg border bg-card px-4 py-3.5" aria-labelledby="running-now">
        <h2 id="running-now" className="font-display text-[0.9375rem] font-semibold">Running now</h2>
        {active.isError ? (
          <ErrorState what="running work" onRetry={() => void active.refetch()} />
        ) : active.isLoading ? (
          <LoadingState shape="list" label="Loading running work" />
        ) : running.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing is running right now. Analyses and syncs you start show up here while they work.</p>
        ) : (
          <ul className="divide-y">
            {running.map((job) => (
              <RunningRow key={job._id} job={job} focused={focusJobId === job._id} onStop={() => setStopping(job)} />
            ))}
          </ul>
        )}
      </section>
      <ConfirmAction
        open={stopping !== null}
        onOpenChange={(o) => { if (!o) setStopping(null); }}
        title="Stop this work?"
        what={stopping ? `${jobTitle(stopping)} stops. Work already in flight finishes, then everything else stops.` : ""}
        stops="You can start it again later from the page that began it."
        cost="free"
        confirmLabel="Yes, stop it"
        cancelLabel="Keep it running"
        destructive
        onConfirm={() => {
          if (!stopping) return;
          cancel.mutate(stopping._id, {
            onSuccess: () => toast.success("Stopping. It ends at the next safe point."),
            onError: (e: Error) => toast.error(e.message || "Could not stop it. Try again."),
          });
        }}
      />

      <Toolbar chips={ACTIVITY_PILLARS.map((p) => ({ key: p.key, label: p.label }))} value={pillar} onChange={setPillar} />
      <WorkLog
        rows={log.rows}
        status={log.status}
        onRetry={log.refetch}
        windowLabel={w.label}
        activityHref={null}
        emptyText={pillar === "all" ? "Nothing to show for this window yet." : "Nothing to show for this pillar in this window yet."}
      />
      {log.note ? <p className="text-micro text-muted-foreground">{log.note}</p> : null}
      {log.status === "ok" && log.hasMore ? (
        <div className="flex justify-center">
          <Button variant="outline" size="sm" onClick={log.loadMore} disabled={log.loadingMore}>
            {log.loadingMore ? "Loading…" : "Show more"}
          </Button>
        </div>
      ) : null}

      <section className="grid gap-2 rounded-lg border bg-card px-4 py-3.5" aria-labelledby="did-not-finish">
        <h2 id="did-not-finish" className="font-display text-[0.9375rem] font-semibold">Did not finish</h2>
        {recent.isError ? (
          <ErrorState what="finished work" onRetry={() => void recent.refetch()} />
        ) : recent.isLoading ? (
          <LoadingState shape="list" label="Loading finished work" />
        ) : failed.length === 0 ? (
          <EmptyState title="Nothing failed in the last 24 hours" />
        ) : (
          <ul className="divide-y">
            {failed.map((job) => <FailedRow key={job._id} job={job} focused={focusJobId === job._id} />)}
          </ul>
        )}
      </section>
    </div>
  );
}

function RunningRow({ job, focused, onStop }: { job: Job; focused: boolean; onStop: () => void }) {
  const [open, setOpen] = useState(false);
  const total = job.progress?.totalUnits ?? 0;
  const done = job.progress?.processedUnits ?? 0;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  const hasChildren = (job.childrenTotal ?? 0) > 0;
  return (
    <li className={cn("grid gap-1.5 py-2.5", focused && "rounded-md bg-primary/5 ring-1 ring-primary")}>
      <div className="flex flex-wrap items-center gap-2">
        {hasChildren ? (
          <button type="button" aria-expanded={open} aria-label={open ? "Hide batches" : "Show batches"} className="text-muted-foreground" onClick={() => setOpen((v) => !v)}>
            {open ? <ChevronDown className="size-4" aria-hidden="true" /> : <ChevronRight className="size-4" aria-hidden="true" />}
          </button>
        ) : null}
        <div className="min-w-0 grow">
          <b className="text-sm">{jobTitle(job)}</b>
          <p className="text-micro text-muted-foreground">
            {job.progress?.currentLabel || (job.displayHint ?? "Working")} · started {formatDate(job.createdAt, null)}
            {hasChildren ? ` · ${job.childrenDone ?? 0} of ${job.childrenTotal} batches` : ""}
          </p>
        </div>
        <StatusPill tone={job.cancelRequested ? "med" : "info"}>{job.cancelRequested ? "Stopping" : job.status === "pending" ? "Queued" : "Running"}</StatusPill>
        {!job.cancelRequested ? <Button size="sm" variant="outline" onClick={onStop}>Stop</Button> : null}
      </div>
      {total > 0 ? (
        <div className="flex items-center gap-2">
          <Progress value={pct} aria-label={`${jobTitle(job)} progress`} className="h-1.5 w-40" />
          <span className="text-micro tabular-nums text-muted-foreground">{pct}% · {done} of {total}</span>
        </div>
      ) : null}
      {open && hasChildren ? <Children jobId={job._id} /> : null}
    </li>
  );
}

function Children({ jobId }: { jobId: string }) {
  const { data, isLoading, isError, refetch } = useJobDetail(jobId);
  if (isLoading) return <LoadingState shape="list" />;
  if (isError) return <ErrorState what="the batches" onRetry={() => void refetch()} />;
  return (
    <ul className="grid gap-1 pl-6 text-micro">
      {(data?.children ?? []).map((c) => (
        <li key={c._id} className="flex items-center gap-2">
          <StatusPill tone={c.status === "failed" ? "crit" : c.status === "done" ? "ok" : "info"}>{c.status === "done" ? "Done" : c.status === "failed" ? "Failed" : c.status === "cancelled" ? "Stopped" : "Running"}</StatusPill>
          <span className="min-w-0 grow truncate">{c.displayName || `Batch ${c._id.slice(-6)}`}</span>
          <span className="tabular-nums text-muted-foreground">{c.progress?.processedUnits ?? 0} of {c.progress?.totalUnits ?? 0}</span>
        </li>
      ))}
    </ul>
  );
}

function FailedRow({ job, focused }: { job: Job; focused: boolean }) {
  const d = failedJobDetail(job);
  const retry = useRetryJob();
  return (
    <li className={cn("grid gap-1 py-2.5", focused && "rounded-md bg-primary/5 ring-1 ring-primary")}>
      <div className="flex flex-wrap items-center gap-2">
        <b className="min-w-0 grow text-sm">{jobTitle(job)}</b>
        <StatusPill tone="crit">Failed</StatusPill>
        {d.retryNow ? (
          <Button
            size="sm"
            variant="outline"
            disabled={retry.isPending}
            onClick={() =>
              retry.mutate(job._id, {
                onSuccess: () => toast.success("Started again as a new task."),
                onError: (e) => toast.error(e instanceof Error ? e.message : "Could not start it again."),
              })
            }
          >
            {retry.isPending ? "Starting…" : "Run again"}
          </Button>
        ) : d.retry ? (
          <Button asChild size="sm" variant="outline"><Link href={d.retry.href}>Try again: {d.retry.label}</Link></Button>
        ) : null}
      </div>
      <p className="text-micro text-muted-foreground">{d.what} {d.charged} <Link href="/dashboard/peaks" className="underline">Open Peaks</Link></p>
    </li>
  );
}
