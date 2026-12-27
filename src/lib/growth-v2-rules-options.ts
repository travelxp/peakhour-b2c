import { ApiError } from "@/lib/api";

/**
 * The Growth rules query, in one light place: the key and options the Rules screen (lib/api/growth-v2.ts) and the dashboard shell
 * (lib/growth-v2-rules-shell.ts) must agree on. Keep this file free of growth-v2 imports; the shell imports it without the api module.
 */
export const growthV2RulesKey = (businessId: string | undefined) => ["growth-v2", businessId ?? "none", "rules"] as const;

export const GROWTH_V2_RULES_STALE_MS = 60_000;

/**
 * An api answer (a 403 for a business without Growth) is an answer, not a blip, so it is not retried; anything else, such as a chunk
 * that failed to load after a deploy, gets two more tries.
 */
export const growthV2RulesRetry = (failureCount: number, error: unknown): boolean => !(error instanceof ApiError) && failureCount < 2;
