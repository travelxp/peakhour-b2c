"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";

/** GET /v1/autonomy/pause-notice: what this business is told when Peakhour's own team pauses its automatic work, and when it is back on. */
export type PauseNotice =
  | { state: "none" }
  | { state: "paused"; since: string | null; sentence: string }
  | { state: "back_on"; since: string; emergencyStop: boolean; notSent: { posts: number; campaigns: number; repeats: number } };

/**
 * One read for Home's notice and for the line on every other page. It is asked again while the page stays open, so a pause pressed by Peakhour shows without a reload.
 * ★A failed read is `isError` with no data: Home says it could not check. It is never read as "not paused".
 */
export function usePauseNotice() {
  const { org, business } = useAuth();
  return useQuery({
    queryKey: ["pause-notice", org?._id ?? null, business?._id ?? null],
    queryFn: () => api.get<PauseNotice>("/v1/autonomy/pause-notice"),
    enabled: !!org && !!business,
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
  });
}

/** Close the "back on" notice for this business: only the one on screen (`since`), so a later notice is never closed unseen. */
export function useClosePauseNotice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (since: string) => api.post<{ closed: boolean }>("/v1/autonomy/pause-notice/close", { since }),
    onError: () => void toast.error("Couldn't close that. Try again in a moment."),
    onSettled: () => qc.invalidateQueries({ queryKey: ["pause-notice"] }),
  });
}
