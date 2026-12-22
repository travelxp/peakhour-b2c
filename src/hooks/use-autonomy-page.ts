"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { useActiveStore } from "@/providers/active-store-provider";
import { AUTONOMY_KEY, type AutonomyGuardrails, type AutonomyLevel } from "@/hooks/use-commerce-autonomy";
import type { AutoWriteInput } from "@/lib/auto-write";

/** The guardrails the api accepts on a dial write; `marginFloorPct` is on the wire but not on the older hook type. */
export type DialGuardrails = AutonomyGuardrails & { marginFloorPct?: number };

/** The current role in the active organisation (null until it is known). */
export function useOrgRole(): string | null {
  const { org, orgs } = useAuth();
  return orgs.find((o) => o._id === org?._id)?.role ?? null;
}

/** PUT /v1/commerce/autonomy: the level and, when given, the limits (written whole, as the api reads a missing key as "leave"). */
export function useSaveCommerceDial() {
  const store = useActiveStore();
  const qc = useQueryClient();
  const { org } = useAuth();
  return useMutation({
    mutationFn: (v: { agent: string; channel: string; level: AutonomyLevel; guardrails?: DialGuardrails }) => {
      const guardrails = { ...(v.guardrails ?? {}) } as DialGuardrails & { reversibilityWindowHours?: number };
      delete guardrails.reversibilityWindowHours;
      return api.put(store.path("/v1/commerce/autonomy"), {
        agent: v.agent,
        channel: v.channel,
        level: v.level,
        ...(v.guardrails ? { guardrails } : {}),
      });
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: [AUTONOMY_KEY, org?._id ?? null, store.merchantId ?? null] }),
  });
}

/** POST /v1/content/auto-write/stop-scheduled: the Emergency stop's content half. Cancels every not-yet-sent post Peakhour scheduled by itself; answers how many (idempotent: a second press answers 0). */
export function useStopScheduledPosts() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<{ cancelled: number; channelsSetToAsk: string[] }>("/v1/content/auto-write/stop-scheduled", {}),
    onSettled: () => void qc.invalidateQueries({ queryKey: ["content-auto-write"] }),
  });
}

/** PATCH /v1/growth/settings { adsHalted }: stops (or lifts the stop on) all advertising for the business. */
export function useHaltAds() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (halted: boolean) =>
      api.patch("/v1/growth/settings", halted ? { adsHalted: true, adsHaltReason: "Emergency stop from Settings > Autonomy" } : { adsHalted: false }),
    onSettled: () => void qc.invalidateQueries({ queryKey: ["growth-v2"] }),
  });
}

/** PUT /v1/content/auto-write. */
export function useSaveAutoWrite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: AutoWriteInput) => api.put("/v1/content/auto-write", input),
    onSettled: () => void qc.invalidateQueries({ queryKey: ["content-auto-write"] }),
  });
}
