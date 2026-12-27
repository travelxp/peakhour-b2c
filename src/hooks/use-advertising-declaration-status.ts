"use client";

import { useQuery } from "@tanstack/react-query";
import { growthApi } from "@/lib/api/growth";
import {
  declarationGateState,
  declarationNeedsConfirming,
  type DeclarationGateState,
} from "@/lib/ads-declaration-gate";

/**
 * ★ONE QUERY, ONE KEY. The declaration card, the guardrails card and this hook all read `["growth-settings"]`, so a save (the
 * card writes the PATCH envelope straight into the cache) refreshes the gate, the banner and the card in the same render.
 * The options live here so the card cannot drift from the hook into a second cache entry.
 */
export const GROWTH_SETTINGS_QUERY_KEY = ["growth-settings"] as const;

export const growthSettingsQueryOptions = {
  queryKey: GROWTH_SETTINGS_QUERY_KEY,
  queryFn: () => growthApi.settings(),
  staleTime: 60_000,
  refetchOnWindowFocus: false,
} as const;

export interface AdvertisingDeclarationStatus {
  /** The api's verdict (`declarationStatus.state`), or `unknown` when it said nothing. */
  state: DeclarationGateState;
  reason?: string;
  /** True only when the api said a create would be refused. `unknown` is false: the api refusal stays the net. */
  needsConfirming: boolean;
  isLoading: boolean;
}

/**
 * Whether the business's advertising declaration would let a campaign be created. Reads `declarationStatus` from the growth
 * settings envelope and NEVER compares notice versions itself.
 */
export function useAdvertisingDeclarationStatus(options?: { enabled?: boolean }): AdvertisingDeclarationStatus {
  const q = useQuery({ ...growthSettingsQueryOptions, enabled: options?.enabled ?? true });
  const field = q.data?.declarationStatus;
  const state = declarationGateState(field);
  return {
    state,
    reason: field?.reason,
    needsConfirming: declarationNeedsConfirming(state),
    isLoading: q.isLoading,
  };
}
