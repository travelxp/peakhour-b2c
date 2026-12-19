"use client";

import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/providers/auth-provider";
import type { RulesResponse, V2Result } from "@/lib/api/growth-v2";

/**
 * The dashboard shell's read of the Growth rules (does a mandate exist, which decides the nav). It is the SAME query as
 * `useGrowthV2Rules` in lib/api/growth-v2.ts (same key, same fetch, same options), so the Rules screen shares its cache entry; the
 * difference is that the Growth api module (about 16 KB with its helpers) is fetched when the query runs, not bundled into the shell.
 * Keep the options below equal to useGrowthV2Rules; growth-v2-rules-shell.test.ts pins the key.
 */
export function useGrowthV2RulesForShell() {
  const { business } = useAuth();
  return useQuery<V2Result<RulesResponse>>({
    queryKey: ["growth-v2", business?._id ?? "none", "rules"],
    queryFn: async () => (await import("@/lib/api/growth-v2")).loadGrowthV2Rules(),
    enabled: !!business?._id,
    staleTime: 60_000,
    // The nav asks on every dashboard page; a 403 for a business without Growth is an answer, not a blip.
    retry: false,
  });
}
