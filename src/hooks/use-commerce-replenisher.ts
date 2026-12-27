"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { useActiveStore } from "@/providers/active-store-provider";
import { ACTIVITY_KEY } from "@/hooks/use-commerce-activity";

/**
 * Commerce Replenisher hooks (P2.2/P2.3). `useReplenisher` reads the free
 * per-location restock plan (GET /v1/commerce/replenisher); `useReplenisherBrief`
 * runs the paid AI restock brief (POST /v1/commerce/replenisher/brief,
 * Peaks-metered); `useProposeRestock` records a restock intent as a proposed
 * cmrc_actions row (POST /v1/commerce/replenisher/propose).
 */

export interface RestockCandidate {
  /** A restock proposal for this product is already waiting in Needs you (the api says so, so a reload still shows it). Absent on an older api. */
  proposed?: boolean | null;
  productId: string | null;
  sourceProductId: string;
  title: string;
  locationId: string | null;
  locationName: string | null;
  currentStock: number;
  locationStock: number | null;
  unitsSold: number;
  dailyVelocity: number;
  daysOfCover: number | null;
  recommendedRestockQty: number;
  /** Units on purchase orders not yet marked received; already taken off `recommendedRestockQty`. Absent on an older api. */
  onOrder?: number;
  /** Numbers of the purchase orders counted in `onOrder` ("PO-0011"). */
  onOrderNumbers?: string[];
  /** Last year's season scaling of the daily pace (0.5-3), or null when there is too little history. Absent on an older api. */
  seasonFactor?: number | null;
  seasonReason?: string | null;
  lostSalesAvoidedMinor: number | null;
  currency: string | null;
  reason: string;
  vendor?: string | null;
  /** The lead time and days of cover this row was sized with (the vendor's saved terms, else the defaults). */
  leadTimeDays?: number;
  coverDays?: number;
  termsAreDefault?: boolean;
}

export interface RestockLocation {
  id: string;
  name: string;
  type: string;
  isDefault: boolean;
}

export interface PlanVendor {
  vendor: string;
  leadTimeDays: number;
  coverDays: number;
  isDefault: boolean;
  lastDaysToArrive?: number | null;
}

export interface RestockPlan {
  vendors?: PlanVendor[];
  windowDays: number;
  targetCoverDays: number;
  leadTimeDays: number;
  scanned: boolean;
  truncated: boolean;
  locations: RestockLocation[];
  candidates: RestockCandidate[];
  /** Selling products left out of `candidates` only because units on an open order cover the need. Absent on an older api. */
  coveredByOrders?: Array<{ sourceProductId: string; onOrder: number }>;
  totalLostSalesAvoidedMinor: number;
  currency: string | null;
}

export const REPLENISHER_KEY = "commerce-replenisher";

export function useReplenisher() {
  const store = useActiveStore();
  const { isAuthenticated, org } = useAuth();
  return useQuery<RestockPlan>({
    queryKey: [REPLENISHER_KEY, org?._id ?? null, store.merchantId ?? null],
    queryFn: () => api.get<RestockPlan>(store.path("/v1/commerce/replenisher")),
    enabled: isAuthenticated && !!org?._id,
    staleTime: 5 * 60_000,
    // A missing store / unsynced catalog returns 4xx — don't hammer it.
    retry: false,
  });
}

export interface ReplenisherBrief {
  plan: RestockPlan;
  brief: string;
}

export function useReplenisherBrief() {
  const store = useActiveStore();
  return useMutation<ReplenisherBrief, Error>({
    mutationFn: () => api.post<ReplenisherBrief>(store.path("/v1/commerce/replenisher/brief"), {}),
  });
}

export interface ProposeRestockResult {
  actionId: string | null;
  candidate: RestockCandidate;
}

export function useProposeRestock() {
  const store = useActiveStore();
  const qc = useQueryClient();
  const { org } = useAuth();
  return useMutation<ProposeRestockResult, Error, string>({
    mutationFn: (sourceProductId: string) =>
      api.post<ProposeRestockResult>(store.path("/v1/commerce/replenisher/propose"), { sourceProductId }),
    onSettled: () => {
      // The proposal shows up in the "engine did this" digest.
      qc.invalidateQueries({ queryKey: [ACTIVITY_KEY, org?._id ?? null] });
    },
  });
}
