"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { useActiveStore } from "@/providers/active-store-provider";
import { ACTIVITY_KEY } from "@/hooks/use-commerce-activity";

/**
 * Commerce Reputation hooks (P2.7/P2.8). `useReviewsSummary` reads the free
 * aggregation (GET /reviews); `useReviewsList` the recent reviews
 * (GET /reviews/list); `useAnalyzeReviews` runs the paid batch analysis;
 * `useDraftResponse` drafts a reply (paid); `useProposeFix` records a PDP-fix
 * intent.
 */

export type ReviewSentiment = "positive" | "negative" | "neutral" | "mixed";

export interface ThemeStat {
  theme: string;
  count: number;
  negativeCount: number;
  /** Rising or Steady by the api's rule; null when no review of the theme is dated (the page shows no pill). Absent on an older api. */
  trend?: "rising" | "steady" | null;
  recentCount?: number;
  priorCount?: number;
  /** ISO day of the earliest dated review of the theme. */
  firstMentionAt?: string | null;
  /** The product the theme is about (60% or more of its mentions in the window), or null: then no name is shown. */
  product?: { id: string; name: string } | null;
}

export interface ReputationSummary {
  totalReviews: number;
  analysedReviews: number;
  pendingReviews: number;
  respondedReviews: number;
  averageRating: number | null;
  ratingDistribution: Record<string, number>;
  sentimentBreakdown: Record<ReviewSentiment, number>;
  topThemes: ThemeStat[];
  /** Reviews dated inside the asked window ("from N new reviews"); absent on an older api or when no window was asked for. */
  reviewsInWindow?: number;
}

export interface ReviewListItem {
  id: string;
  title: string | null;
  bodySnippet: string | null;
  rating: number | null;
  authorName: string | null;
  sentiment: ReviewSentiment | null;
  themes: string[];
  reviewedAt: string | null;
  responseStatus: "drafted" | "published" | null;
  responseDraft: string | null;
  /** The review app or store the review was read from ("woocommerce", ...). */
  source?: string | null;
  /** Pressing Publish reply would post it (the api asks the source). Absent from an older api, or when it could not be checked. */
  canPublish?: boolean;
  /** What the shown draft promises ("a refund", ...). Empty when nothing. Absent from an api that predates the guard. */
  promises?: string[];
}

export type ReviewListFilter = "all" | "needs_response" | "negative";

export const SUMMARY_KEY = "commerce-reputation-summary";
export const LIST_KEY = "commerce-reputation-list";

/** `w`: the page's window, so Top issues counts that window's reviews and may name the product a theme is about. */
export function useReviewsSummary(w?: { from: string; to: string }) {
  const store = useActiveStore();
  const { isAuthenticated, org } = useAuth();
  return useQuery<ReputationSummary>({
    queryKey: [SUMMARY_KEY, org?._id ?? null, store.merchantId ?? null, w?.from ?? null, w?.to ?? null],
    queryFn: () => api.get<ReputationSummary>(store.path(w ? `/v1/commerce/reviews?from=${w.from}&to=${w.to}` : "/v1/commerce/reviews")),
    enabled: isAuthenticated && !!org?._id,
    staleTime: 5 * 60_000,
    retry: false,
  });
}

export function useReviewsList(filter: ReviewListFilter = "needs_response") {
  const store = useActiveStore();
  const { isAuthenticated, org } = useAuth();
  return useQuery<{ items: ReviewListItem[]; total?: number }>({
    queryKey: [LIST_KEY, org?._id ?? null, filter, store.merchantId ?? null],
    queryFn: () => api.get<{ items: ReviewListItem[]; total?: number }>(store.path(`/v1/commerce/reviews/list?filter=${filter}`)),
    enabled: isAuthenticated && !!org?._id,
    staleTime: 5 * 60_000,
    retry: false,
  });
}

export interface AnalyzeResult {
  analysed: number;
  summary: ReputationSummary;
}

export function useAnalyzeReviews() {
  const store = useActiveStore();
  const qc = useQueryClient();
  const { org } = useAuth();
  return useMutation<AnalyzeResult, Error>({
    mutationFn: () => api.post<AnalyzeResult>(store.path("/v1/commerce/reviews/analyze"), {}),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [SUMMARY_KEY, org?._id ?? null] });
      qc.invalidateQueries({ queryKey: [LIST_KEY, org?._id ?? null] });
    },
  });
}

export interface DraftResult {
  reviewId: string;
  draft: string;
  promises?: string[];
}

export function useDraftResponse() {
  const store = useActiveStore();
  const qc = useQueryClient();
  const { org } = useAuth();
  return useMutation<DraftResult, Error, string>({
    mutationFn: (reviewId: string) =>
      api.post<DraftResult>(store.path(`/v1/commerce/reviews/${reviewId}/draft-response`), {}),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [LIST_KEY, org?._id ?? null] });
    },
  });
}

export function useProposeFix() {
  const store = useActiveStore();
  const qc = useQueryClient();
  const { org } = useAuth();
  return useMutation<{ actionId: string | null }, Error, string>({
    mutationFn: (theme: string) =>
      api.post<{ actionId: string | null }>(store.path("/v1/commerce/reviews/propose-fix"), { theme }),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: [ACTIVITY_KEY, org?._id ?? null] });
    },
  });
}
