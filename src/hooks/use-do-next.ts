"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { getDoNext, getHomeIdeas, getHomeSetup, postIdeasShown, setIdeaState, setJobState, type DoNextJobWire, type DoNextView, type DoNextWire, type HomeIdeaWire, type IdeaReason, type JobAction } from "@/lib/api/do-next";
import { IGNORE_TOAST, LATER_TOAST } from "@/lib/do-next-words";
import { needsYouKey } from "@/hooks/use-needs-you";
import { useAuth } from "@/providers/auth-provider";

export const doNextKey = (businessId: string | undefined, view?: DoNextView) => (view ? (["do-next", businessId ?? "none", view] as const) : (["do-next", businessId ?? "none"] as const));

export interface DoNext {
  jobs: DoNextJobWire[];
  /** Visible jobs of class c and a: what the header counts. Null when a source failed, never 0. */
  total: number | null;
  failed: DoNextWire["failed"];
  status: "ok" | "error" | "loading";
  refetch: () => void;
}

/**
 * ONE list behind the header's "Needs you · N", Home's Do next and Content home's Needs you (GET /v1/do-next). The header and Home use the
 * same cache entry (`view=home`), so the number and the list cannot disagree.
 */
export function useDoNext(view: DoNextView = "home", options: { enabled?: boolean } = {}): DoNext {
  const { business } = useAuth();
  const q = useQuery({ queryKey: doNextKey(business?._id, view), queryFn: () => getDoNext(view), enabled: Boolean(business?._id) && (options.enabled ?? true), staleTime: 30_000, refetchInterval: 60_000 });
  return {
    jobs: q.data?.jobs ?? [],
    total: q.data ? q.data.total : null,
    failed: q.data?.failed ?? [],
    status: q.data ? "ok" : q.isError ? "error" : "loading",
    refetch: () => void q.refetch(),
  };
}

/** The list without a job; the header count drops by one for a job it counted. Pure, exported for tests. */
export function withoutJob(data: DoNextWire, key: string): DoNextWire {
  const job = data.jobs.find((j) => j.key === key);
  if (!job) return data;
  return { ...data, jobs: data.jobs.filter((j) => j.key !== key), total: data.total !== null && job.cls !== "s" ? Math.max(data.total - 1, 0) : data.total };
}

/**
 * Do later and Ignore: the row leaves at once (every cached view, so Home and Content home agree), the api stores it, a failure puts it back and says so,
 * and the toast offers Undo for five seconds (a `clear`).
 */
export function useJobActions() {
  const qc = useQueryClient();
  const { business } = useAuth();
  const base = React.useMemo(() => doNextKey(business?._id), [business?._id]);
  return React.useCallback(
    async (job: DoNextJobWire, action: Exclude<JobAction, "clear">) => {
      await qc.cancelQueries({ queryKey: base });
      const before = qc.getQueriesData<DoNextWire>({ queryKey: base });
      qc.setQueriesData<DoNextWire>({ queryKey: base }, (d) => (d ? withoutJob(d, job.key) : d));
      try {
        await setJobState(job.key, action);
      } catch {
        for (const [k, d] of before) qc.setQueryData(k, d);
        toast.error("Couldn't save that. It is back in the list.");
        return;
      }
      const words = action === "later" ? LATER_TOAST[job.cls] : (IGNORE_TOAST[job.cls] ?? "Ignored.");
      toast(words, {
        duration: 5000,
        action: {
          label: "Undo",
          onClick: () => {
            void setJobState(job.key, "clear")
              .catch(() => toast.error("Couldn't undo that."))
              .finally(() => {
                void qc.invalidateQueries({ queryKey: base });
                void qc.invalidateQueries({ queryKey: needsYouKey(business?._id) });
              });
          },
        },
      });
      void qc.invalidateQueries({ queryKey: base });
      // the sidebar badges still read the per-pillar counts: refresh them so they agree with the header
      void qc.invalidateQueries({ queryKey: needsYouKey(business?._id) });
    },
    [qc, base, business?._id],
  );
}

export const homeSetupKey = (businessId: string | undefined) => ["home", "setup", businessId ?? "none"] as const;
export function useHomeSetup() {
  const { business } = useAuth();
  return useQuery({ queryKey: homeSetupKey(business?._id), queryFn: getHomeSetup, enabled: Boolean(business?._id), staleTime: 30_000 });
}

export const homeIdeasKey = (businessId: string | undefined) => ["home", "ideas", businessId ?? "none"] as const;

/** "Peakhour recommends": the ideas, and one `shown` post per idea per mount. */
export function useHomeIdeas() {
  const { business } = useAuth();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: homeIdeasKey(business?._id), queryFn: getHomeIdeas, enabled: Boolean(business?._id), staleTime: 60_000 });
  const reported = React.useRef(new Set<string>());
  const ideas = q.data?.ideas;
  React.useEffect(() => {
    const fresh = (ideas ?? []).map((i) => i.key).filter((k) => !reported.current.has(k));
    if (fresh.length === 0) return;
    fresh.forEach((k) => reported.current.add(k));
    void postIdeasShown(fresh).catch(() => fresh.forEach((k) => reported.current.delete(k)));
  }, [ideas]);
  const drop = React.useCallback((key: string) => qc.setQueryData<{ ideas: HomeIdeaWire[]; generatedAt: string }>(homeIdeasKey(business?._id), (d) => (d ? { ...d, ideas: d.ideas.filter((i) => i.key !== key) } : d)), [qc, business?._id]);
  const restore = React.useCallback(() => void qc.invalidateQueries({ queryKey: homeIdeasKey(business?._id) }), [qc, business?._id]);
  const act = useMutation({
    mutationFn: (v: { key: string; action: "ignore" | "open" | "clear" | "later"; reason?: IdeaReason }) => setIdeaState(v.key, v.action, v.reason),
  });
  return { ideas: ideas ?? [], status: (q.data ? "ok" : q.isError ? "error" : "loading") as "ok" | "error" | "loading", refetch: () => void q.refetch(), drop, restore, send: act.mutateAsync };
}
