"use client";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { recordParams, type MonthlySummary, type RecordFilters, type RecordPage } from "@/lib/peaks-record";

/** Under the credits key, so everything that refreshes Peaks refreshes these. */
const KEY = "/v1/dashboard/credits";

/** The api shows Peaks records to owners and admins only: this refusal is not an error to retry. */
export const isOwnerAdminOnly = (error: unknown): boolean => error instanceof ApiError && error.code === "PEAKS_OWNER_ADMIN_ONLY";
const retry = (count: number, error: unknown) => !isOwnerAdminOnly(error) && count < 2;

export function usePeaksRecord(filters: RecordFilters, ready: boolean) {
  const { isAuthenticated, org, business } = useAuth();
  const params = recordParams(filters);
  return useInfiniteQuery({
    queryKey: [KEY, "record", org?._id ?? null, business?._id ?? null, params],
    queryFn: ({ pageParam }) => api.get<RecordPage>(`${KEY}/charges`, { ...params, ...(pageParam ? { before: pageParam } : {}) }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next ?? undefined,
    enabled: ready && isAuthenticated && !!org?._id,
    staleTime: 60_000,
    retry,
  });
}

/** One month's figures. `month` empty: the api's answer for last month. */
export function useMonthlySummary(month: string, business: string, ready: boolean) {
  const { isAuthenticated, org, business: session } = useAuth();
  return useQuery({
    queryKey: [KEY, "monthly", org?._id ?? null, session?._id ?? null, month, business],
    queryFn: () => api.get<MonthlySummary>(`${KEY}/monthly`, { month, ...(business ? { business } : {}) }),
    enabled: ready && isAuthenticated && !!org?._id,
    staleTime: 60_000,
    retry,
  });
}

/** The zone every Peaks month is counted in: the account's, whichever business is signed in. */
export function useMonthZone() {
  const { isAuthenticated, org } = useAuth();
  return useQuery({
    queryKey: [KEY, "month-zone", org?._id ?? null],
    queryFn: () => api.get<{ timeZone: string; own: boolean; businessName: string | null }>(`${KEY}/month-zone`),
    enabled: isAuthenticated && !!org?._id,
    staleTime: 5 * 60_000,
    retry,
  });
}

export interface MonthlyEmail {
  on: boolean;
  /** Their "Your account" emails are off, so this one is not sent even when `on`. */
  accountOff?: boolean;
  /** The words last month's email would say; absent when nothing was charged, null when they could not be read. */
  preview?: { subject: string; lines: string[] } | null;
}

export function useMonthlyEmail(month: string, ready: boolean) {
  const { isAuthenticated, org } = useAuth();
  const qc = useQueryClient();
  const key = [KEY, "monthly-email", org?._id ?? null, month];
  const read = useQuery({
    queryKey: key,
    queryFn: () => api.get<MonthlyEmail>(`${KEY}/monthly/email`, { month }),
    enabled: ready && isAuthenticated && !!org?._id,
    staleTime: 60_000,
    retry,
  });
  const set = useMutation({
    mutationFn: (on: boolean) => api.put<{ on: boolean }>(`${KEY}/monthly/email`, { on }),
    onSuccess: (data) => {
      qc.setQueryData<MonthlyEmail>(key, (prev) => ({ ...prev, on: data.on }));
      // ★ONE SWITCH FOR EVERY MONTH: another month's cached answer must not show the old choice
      void qc.invalidateQueries({ queryKey: [KEY, "monthly-email", org?._id ?? null] });
    },
  });
  return { read, set };
}
