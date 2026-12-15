import type { QueryClient } from "@tanstack/react-query";
import { PRICER_KEY, TESTS_KEY } from "@/hooks/use-commerce-pricer";
import { RECS_KEY } from "@/hooks/use-commerce-recommendations";
import { ACTIONS_KEY } from "@/hooks/use-commerce-actions";

/**
 * A new tax rate or cost per item changes every margin the gates work out, so the reads built on those margins (the Pricing plan and its tests,
 * the recommendations and the waiting actions) are stale until refetched. Cleared by org prefix: a business switch clears the whole cache anyway.
 */
export function invalidateMarginReads(qc: QueryClient, orgId: string | null): Promise<unknown> {
  return Promise.all([PRICER_KEY, TESTS_KEY, RECS_KEY, ACTIONS_KEY].map((k) => qc.invalidateQueries({ queryKey: [k, orgId] })));
}
