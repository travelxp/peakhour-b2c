"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { useActiveStore } from "@/providers/active-store-provider";
import { codOrdersPaths, type CodOrdersFilter, type CodOrdersPage, type CodOrdersTable, type CodWriteAnswer, type CodWritesStatus } from "@/lib/api/commerce-cod-orders";

/**
 * Commerce > Orders (cash on delivery). ★EVERY KEY NAMES THE ORG, THE BUSINESS AND THE STORE, like the Offers hooks, so a switch never shows the last business's orders.
 * The writes are never optimistic: a cancel or a hold is on the store or it is not, so the page moves only when the api has answered.
 */
export const COD_ORDERS_KEY = "commerce-cod-orders";

function useScope() {
  const store = useActiveStore();
  const { isAuthenticated, org, business } = useAuth();
  return { store, enabled: isAuthenticated && !!org?._id && !!business?._id, base: [COD_ORDERS_KEY, org?._id ?? null, business?._id ?? null, store.merchantId ?? null] as const };
}

export function useCodOrdersPage(windowDays: 7 | 28 = 28) {
  const { store, enabled, base } = useScope();
  return useQuery<CodOrdersPage>({ queryKey: [...base, "page", windowDays], queryFn: () => api.get<CodOrdersPage>(store.path(codOrdersPaths.page(windowDays))), enabled, staleTime: 30_000, retry: false });
}

export function useCodOrdersTable(filter: CodOrdersFilter | null) {
  const { store, enabled, base } = useScope();
  return useQuery<CodOrdersTable>({ queryKey: [...base, "table", filter], queryFn: () => api.get<CodOrdersTable>(store.path(codOrdersPaths.table(filter as CodOrdersFilter))), enabled: enabled && !!filter, staleTime: 30_000, retry: false });
}

export function useCodWritesStatus() {
  const { store, enabled, base } = useScope();
  return useQuery<CodWritesStatus>({ queryKey: [...base, "writes"], queryFn: () => api.get<CodWritesStatus>(store.path(codOrdersPaths.writes)), enabled, staleTime: 30_000, retry: false });
}

function useRefresh() {
  const qc = useQueryClient();
  const { org, business } = useAuth();
  return () => qc.invalidateQueries({ queryKey: [COD_ORDERS_KEY, org?._id ?? null, business?._id ?? null] }).then(() => undefined);
}

/** Release hold, Cancel order. The answer carries the api's own sentence, which the page shows whether it worked or not. */
export function useCodOrderAction(kind: "releaseHold" | "cancel") {
  const store = useActiveStore();
  const refresh = useRefresh();
  return useMutation<CodWriteAnswer, Error, { id: string }>({
    mutationFn: ({ id }) => api.post<CodWriteAnswer>(store.path(kind === "cancel" ? codOrdersPaths.cancel(id) : codOrdersPaths.releaseHold(id))),
    onSettled: refresh,
  });
}

/** The pay-online link. `pct` is the percentage the dialog quoted: the api applies nothing if the offer has moved since. */
export function useMakePayOnlineLink() {
  const store = useActiveStore();
  const refresh = useRefresh();
  return useMutation<CodWriteAnswer, Error, { id: string; pct: number }>({
    mutationFn: ({ id, pct }) => api.post<CodWriteAnswer>(store.path(codOrdersPaths.payOnlineLink(id)), { pct }),
    onSettled: refresh,
  });
}

export function useSaveCodSettings() {
  const store = useActiveStore();
  const refresh = useRefresh();
  return useMutation<CodWritesStatus, Error, { rtoCostPerParcel?: number | null; askToConfirm?: boolean }>({
    mutationFn: (body) => api.patch<CodWritesStatus>(store.path(codOrdersPaths.writes), body),
    onSettled: refresh,
  });
}
