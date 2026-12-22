"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ConfirmAction } from "@/components/console/confirm-action";
import { StatusPill } from "@/components/console/status-pill";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useCancelJob, type Job } from "@/hooks/use-jobs";
import { canStop, freshnessWord, jobProgress, jobTitle, runningMeta, stopCopy, type OrgRole } from "@/lib/activity";
import { cn } from "@/lib/utils";

/** "Running now": drawn only while something runs. Each row says who, how far, and its price; Stop opens its box only when pressed. */
export function RunningCard({ jobs, role, focusJobId, updatedAt }: { jobs: Job[]; role: OrgRole; focusJobId: string | null; updatedAt?: number }) {
  // "updates by itself · just now": re-worded every few seconds as the last read ages
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setClock(Date.now()), 5_000);
    return () => clearInterval(t);
  }, []);
  const fresh = updatedAt ? freshnessWord(clock - updatedAt) : undefined;
  const cancel = useCancelJob();
  const [stoppingJob, setStopping] = useState<Job | null>(null);
  // A job that left the list (finished, or stopped by someone else) closes its box: never a box for work that is gone.
  const stopping = stoppingJob && jobs.some((j) => j._id === stoppingJob._id) ? jobs.find((j) => j._id === stoppingJob._id)! : null;
  const copy = stopping ? stopCopy(stopping) : null;
  return (
    <section className="grid gap-2 rounded-lg border bg-card px-4 py-3.5" aria-labelledby="running-now">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 id="running-now" className="font-display text-[0.9375rem] font-semibold">Running now</h2>
        <span className="ml-auto text-sm text-muted-foreground">{jobs.length} · updates by itself{fresh ? ` · ${fresh}` : ""}</span>
      </div>
      <ul className="divide-y">
        {jobs.map((job) => {
          const { done, total } = jobProgress(job);
          const pct = total > 0 ? Math.round((done / total) * 100) : 0;
          return (
            <li key={job._id} className={cn("grid gap-1.5 py-2.5", focusJobId === job._id && "rounded-md bg-primary/5 ring-1 ring-primary")}>
              <div className="flex flex-wrap items-center gap-2">
                <div className="min-w-0 grow">
                  <b className="text-sm">{jobTitle(job)}</b>
                  <p className="text-micro text-muted-foreground">{runningMeta(job)}</p>
                </div>
                <StatusPill tone={job.cancelRequested ? "med" : "info"}>{job.cancelRequested ? "Stopping" : job.status === "pending" ? "Queued" : "Running"}</StatusPill>
                {!job.cancelRequested && canStop(role, job) ? (
                  <Button size="sm" variant="outline" aria-haspopup="dialog" aria-expanded={stopping?._id === job._id} aria-label={`Stop ${jobTitle(job)}`} onClick={() => setStopping(job)}>Stop</Button>
                ) : null}
              </div>
              {total > 0 ? <Progress value={pct} aria-label={`${jobTitle(job)} progress`} className="h-1.5 w-40" /> : null}
            </li>
          );
        })}
      </ul>
      {stopping && copy ? (
        <ConfirmAction
          inline
          open
          onOpenChange={(o) => { if (!o) setStopping(null); }}
          title={`Stop “${jobTitle(stopping)}”?`}
          what={copy.what}
          cost={copy.cost}
          confirmLabel="Stop it"
          cancelLabel="Keep running"
          destructive
          onConfirm={() => {
            const id = stopping._id;
            cancel.mutate(id, {
              onSuccess: () => toast.success("Stopping. It ends at the next safe point."),
              onError: (e: Error) => toast.error(e.message || "Could not stop it. Try again."),
            });
          }}
        />
      ) : null}
    </section>
  );
}
