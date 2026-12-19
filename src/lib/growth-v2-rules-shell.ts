"use client";

import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/providers/auth-provider";
import type { RulesResponse, V2Result } from "@/lib/api/growth-v2";
import { GROWTH_V2_RULES_STALE_MS, growthV2RulesKey, growthV2RulesRetry } from "@/lib/growth-v2-rules-options";

/**
 * The dashboard shell's read of the Growth rules (does a mandate exist, which decides the nav). It is the SAME query as
 * `useGrowthV2Rules` in lib/api/growth-v2.ts (key and options come from lib/growth-v2-rules-options.ts), so the Rules screen shares
 * its cache entry; the difference is that the Growth api module (about 16 KB with its helpers) is fetched when the query runs, not
 * bundled into the shell. A failed chunk load is retried (growthV2RulesRetry), so a tab left open across a deploy recovers.
 */
export function useGrowthV2RulesForShell() {
  const { business } = useAuth();
  return useQuery<V2Result<RulesResponse>>({
    queryKey: growthV2RulesKey(business?._id),
    queryFn: async () => (await import("@/lib/api/growth-v2")).loadGrowthV2Rules(),
    enabled: !!business?._id,
    staleTime: GROWTH_V2_RULES_STALE_MS,
    retry: growthV2RulesRetry,
  });
}
