"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { ACTIONS_KEY } from "@/hooks/use-commerce-actions";
import { useActiveStore } from "@/providers/active-store-provider";

/**
 * Commerce recommendations — the engine's proposals for the Command Center's
 * "Needs you" rail (GET /v1/commerce/recommendations, api#833). Approve/reject
 * are optimistic: the row leaves the pending list immediately and the summary's
 * pending-approvals count is refreshed.
 */

export interface RecommendationPreview {
  id: string;
  title: string | null;
  imageUrl: string | null;
}

export interface Recommendation {
  id: string;
  type: string;
  title: string;
  subtitle: string | null;
  suggestedDiscount: number;
  suggestedDurationHours: number;
  /** AI-estimated revenue lift in MAJOR units of `currency` (not minor units). */
  expectedRevenueRange: { min: number; max: number; currency: string } | null;
  confidenceScore: number;
  reasonSummary: string;
  approvalStatus: string;
  productCount: number;
  productsPreview: RecommendationPreview[];
  /** The Peaks the model call that wrote this idea cost (the WHOLE set's charge when `peaksUnits` > 1). Null or absent = not recorded. */
  peaksCharged?: number | null;
  peaksUnits?: number | null;
  createdAt: string | null;
}

export interface RecommendationPage {
  items: Recommendation[];
  total: number;
  /** The whole pending list (not this page) split into price tests and the rest. Absent on an api that predates it. */
  totalsByKind?: { price: number; offer: number; other: number };
  page: number;
  limit: number;
  pages: number;
}

export const RECS_KEY = "commerce-recommendations";
const SUMMARY_KEY = "commerce-summary";

export function useCommerceRecommendations() {
  const store = useActiveStore();
  const { isAuthenticated, org, business } = useAuth();
  return useQuery<RecommendationPage>({
    // ★the business is in the key: a switch of business must never show the last one's ideas
    queryKey: [RECS_KEY, org?._id ?? null, business?._id ?? null, store.merchantId ?? null],
    queryFn: () =>
      api.get<RecommendationPage>(store.path("/v1/commerce/recommendations?status=pending")),
    enabled: isAuthenticated && !!org?._id,
    staleTime: 60_000,
    // A missing store returns 4xx — don't hammer it.
    retry: false,
  });
}

/** The ONE pending recommendation a link names (`?item=`), by id, so one beyond the first page of Campaign ideas still opens. An empty answer is "not pending / not this store's", not a failure. */
export function useRecommendation(id: string | null, enabled: boolean) {
  const store = useActiveStore();
  const { isAuthenticated, org, business } = useAuth();
  return useQuery<RecommendationPage>({
    queryKey: [RECS_KEY, org?._id ?? null, business?._id ?? null, store.merchantId ?? null, "one", id],
    queryFn: () => api.get<RecommendationPage>(store.path(`/v1/commerce/recommendations?status=pending&id=${encodeURIComponent(id as string)}`)),
    enabled: enabled && !!id && isAuthenticated && !!org?._id && !!business?._id,
    staleTime: 30_000,
    retry: false,
  });
}

export type RecommendationDecision = "approve" | "reject";

export function useDecideRecommendation() {
  const store = useActiveStore();
  const qc = useQueryClient();
  const { org, business } = useAuth();
  const recsKey = [RECS_KEY, org?._id ?? null, business?._id ?? null, store.merchantId ?? null];

  return useMutation({
    mutationFn: ({
      id,
      decision,
      reason,
    }: {
      id: string;
      decision: RecommendationDecision;
      reason?: string;
    }) =>
      api.post(
        store.path(`/v1/commerce/recommendations/${id}/${decision}`),
        decision === "reject" && reason ? { reason } : {},
      ),
    // Optimistically drop the decided row from the pending list.
    onMutate: async ({ id }) => {
      await qc.cancelQueries({ queryKey: recsKey });
      const prev = qc.getQueryData<RecommendationPage>(recsKey);
      if (prev) {
        qc.setQueryData<RecommendationPage>(recsKey, {
          ...prev,
          items: prev.items.filter((i) => i.id !== id),
          total: Math.max(0, prev.total - 1),
        });
      }
      return { prev };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) qc.setQueryData(recsKey, ctx.prev);
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: recsKey });
      // pending-approvals count on the Command Center summary
      qc.invalidateQueries({ queryKey: [SUMMARY_KEY, org?._id ?? null] });
      // approving an offer writes an approved action; it belongs in Ready to ship on the same page
      qc.invalidateQueries({ queryKey: [ACTIONS_KEY, org?._id ?? null] });
    },
  });
}
