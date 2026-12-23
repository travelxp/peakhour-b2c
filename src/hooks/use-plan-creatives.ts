"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";

/** What Studio made for one Growth plan (`GET /v1/creative/for-plan/:planId`; the brief stored the plan when "Make 2 more versions" opened Studio). Free read. */
export interface PlanCreative {
  id: string;
  headline: string;
  status: string;
  previewsReady: number;
}

export function usePlanCreatives(planId: string) {
  const { isAuthenticated, org, business } = useAuth();
  return useQuery({
    // org AND business in the key: another business's plan never shares a cache entry
    queryKey: ["plan-creatives", org?._id ?? null, business?._id ?? null, planId],
    queryFn: () => api.get<{ items: PlanCreative[]; total?: number }>(`/v1/creative/for-plan/${encodeURIComponent(planId)}`),
    enabled: isAuthenticated && !!org?._id && !!business?._id,
    staleTime: 15_000,
    // coming back from Studio (a new client navigation) always asks again
    refetchOnMount: "always",
    retry: false,
  });
}
