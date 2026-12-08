"use client";

import { useQuery } from "@tanstack/react-query";
import { getHomeTiles, getSetupChecks } from "@/lib/api/console-home";
import { useAuth } from "@/providers/auth-provider";

/** Whole days the Home tiles can cover: the api's own cap (its windows are N whole UTC days ending today). */
export const HOME_TILES_MAX_DAYS = 90;

/**
 * GET /v1/home/tiles: Sales (store, ads, posts) and Leads for the last N days, each with the N days before. A part with no source is
 * `null` with a reason in the answer; the tile prints the reason, never a 0.
 */
export function useHomeTiles(days: number) {
  const { business } = useAuth();
  const n = Math.min(Math.max(Math.floor(days), 1), HOME_TILES_MAX_DAYS);
  return useQuery({
    queryKey: ["home", "tiles", business?._id ?? "none", n],
    queryFn: () => getHomeTiles(n),
    enabled: Boolean(business?._id),
    staleTime: 30_000,
  });
}

/** GET /v1/home/setup-checks: what the Setup card cannot read from the connections (a test lead delivered). */
export function useSetupChecks(options?: { enabled?: boolean }) {
  const { business } = useAuth();
  return useQuery({
    queryKey: ["home", "setup-checks", business?._id ?? "none"],
    queryFn: getSetupChecks,
    enabled: Boolean(business?._id) && (options?.enabled ?? true),
    staleTime: 30_000,
  });
}
