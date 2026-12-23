import type { QueryClient } from "@tanstack/react-query";
import { ApiError } from "@/lib/api";

/**
 * A pause that crossed a turn-on (2026-12-23 review round 16): the api answers 409 PAUSED_MEANWHILE (the pause held, the ad is paused) or PAUSED_MEANWHILE_REPAUSE_FAILED (the
 * engine's own pause failed, the ad is LIVE). Either way what this page shows is stale, so every ads tab reads the campaign and its Changes again, not only a toast.
 */
export function isPausedMeanwhile(err: unknown): boolean {
  return err instanceof ApiError && (err.code === "PAUSED_MEANWHILE" || err.code === "PAUSED_MEANWHILE_REPAUSE_FAILED");
}

/** Reads the campaign, its Changes and every ad list again after a crossed pause; true when `err` was one. */
export function refreshAfterPausedMeanwhile(qc: QueryClient, err: unknown): boolean {
  if (!isPausedMeanwhile(err)) return false;
  void qc.invalidateQueries({ queryKey: ["growth-campaign-detail"] });
  void qc.invalidateQueries({ queryKey: ["growth-campaign-changes"] });
  void qc.invalidateQueries({ queryKey: ["growth-campaign-adset-ads"] });
  return true;
}

/**
 * The name of an ad another tab of this page already read (an opened ad set's ads), from the query cache. ★Scoped to THIS business's key (["growth-campaign-adset-ads", businessId, ...], the shape
 * meta-ad-sets.tsx writes): another business's cached ads are never read for a name (2026-12-23 review round 16). A placeholder name ("Ad") is not a name.
 */
export function adNameFromCache(qc: QueryClient, businessId: string, id: string): string | undefined {
  for (const [, rows] of qc.getQueriesData<Array<{ id: string; name: string; unnamed?: boolean }>>({ queryKey: ["growth-campaign-adset-ads", businessId] })) {
    const hit = rows?.find((x) => x.id === id);
    if (hit && !hit.unnamed) return hit.name;
  }
  return undefined;
}
