"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getDoNext, getHomeIdeas, getHomeSetup, postIdeasShown, setIdeaState, type DoNextJobWire, type DoNextView, type DoNextWire, type HomeIdeasWire, type IdeaReason } from "@/lib/api/do-next";
import { useAuth } from "@/providers/auth-provider";

/** The header polls Home's list every minute. The Presence page's list reads every place's listing score, so it is read when the page opens and after an action, never on a timer. */
export const doNextPollMs = (view: DoNextView): number | false => (view === "presence" ? false : 60_000);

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
  const q = useQuery({ queryKey: doNextKey(business?._id, view), queryFn: () => getDoNext(view), enabled: Boolean(business?._id) && (options.enabled ?? true), staleTime: 30_000, refetchInterval: doNextPollMs(view) });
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
  const drop = React.useCallback((key: string) => qc.setQueryData<HomeIdeasWire>(homeIdeasKey(business?._id), (d) => (d ? { ...d, ideas: d.ideas.filter((i) => i.key !== key) } : d)), [qc, business?._id]);
  const restore = React.useCallback(() => void qc.invalidateQueries({ queryKey: homeIdeasKey(business?._id) }), [qc, business?._id]);
  const act = useMutation({
    mutationFn: (v: { key: string; action: "ignore" | "open" | "clear" | "later"; reason?: IdeaReason }) => setIdeaState(v.key, v.action, v.reason),
  });
  return { ideas: ideas ?? [], failed: Array.isArray(q.data?.failed) ? q.data.failed : [], watching: Array.isArray(q.data?.watching) ? q.data.watching : [], unlock: (Array.isArray(q.data?.unlock) ? q.data.unlock : []).filter((u) => typeof u?.title === "string" && typeof u?.href === "string" && typeof u?.verb === "string"), status: (q.data ? "ok" : q.isError ? "error" : "loading") as "ok" | "error" | "loading", refetch: () => void q.refetch(), drop, restore, send: act.mutateAsync };
}
