"use client";

import { keepPreviousData, useInfiniteQuery, useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { useActiveStore } from "@/providers/active-store-provider";
import { channelHasCodTools, codStoreOf } from "@/lib/api/commerce-orders";
import { withStore } from "@/lib/commerce-store";
import { codOrdersPaths, type CodOnHold, type CodOrderRow, type CodOrdersFilter, type CodOrdersPage, type CodOrdersTable, type CodWriteAnswer, type CodWritesStatus } from "@/lib/api/commerce-cod-orders";

/**
 * Commerce > Orders (cash on delivery). ★EVERY KEY NAMES THE ORG, THE BUSINESS AND THE STORE, like the Offers hooks, so a switch never shows the last business's orders.
 * The writes are never optimistic: a cancel or a hold is on the store or it is not, so the page moves only when the api has answered.
 * ★THE TOASTS ARE HERE, NOT IN THE ROW: a press refreshes the lists, the row may leave the list, and a callback handed to `mutate` does not run once its row has unmounted.
 */
export const COD_ORDERS_KEY = "commerce-cod-orders";

/** The store the cash-on-delivery tools act on: the picked one when it has them, else the business's first that does (`codStoreOf`). */
export function useCodStore() {
  return codStoreOf(useActiveStore());
}

function useScope() {
  const store = useCodStore();
  const { isAuthenticated, org, business } = useAuth();
  return { store, enabled: isAuthenticated && !!org?._id && !!business?._id, base: [COD_ORDERS_KEY, org?._id ?? null, business?._id ?? null, store.merchantId ?? null] as const };
}

/** The page's first paint; `win` is the report's window (the picker's days, or a custom from/to). */
export function useCodOrdersPage(win: number | { from: string; to: string }, on = true) {
  const { store, enabled, base } = useScope();
  return useQuery<CodOrdersPage>({ queryKey: [...base, "page", typeof win === "number" ? win : `${win.from}..${win.to}`], queryFn: () => api.get<CodOrdersPage>(store.path(codOrdersPaths.page(win))), enabled: enabled && on, ...COD_ORDERS_PAGE_OPTIONS });
}

/**
 * ★THE PREVIOUS WINDOW'S PAGE STAYS ON SCREEN WHILE THE NEXT ONE LOADS (`keepPreviousData`), so a window change redraws the tiles and nothing else: the settings form (and what was typed in it), the pay-online
 * links made this visit, On hold and Recent all stay mounted. Exported for the test that holds it.
 */
export const COD_ORDERS_PAGE_OPTIONS = { staleTime: 30_000, retry: false, placeholderData: keepPreviousData } as const;

export function useCodOnHold(enabled = true) {
  const { store, enabled: on, base } = useScope();
  return useQuery<CodOnHold>({ queryKey: [...base, "on-hold"], queryFn: () => api.get<CodOnHold>(store.path(codOrdersPaths.onHold)), enabled: on && enabled, staleTime: 30_000, retry: false });
}

/** What is on hold in EVERY store with the cash-on-delivery tools, not only the picked one. ★The keys are `useCodOnHold`'s, so the picked store is read once. */
export function useCodOnHoldByStore() {
  const active = useCodStore();
  const { isAuthenticated, org, business } = useAuth();
  const enabled = isAuthenticated && !!org?._id && !!business?._id;
  const tooled = (active.stores ?? []).filter((s) => channelHasCodTools(s.platform));
  const several = (active.stores?.length ?? 0) > 1;
  const list = tooled.length ? tooled.map((s) => ({ name: s.name, id: s.merchantId, merchantId: several ? s.merchantId : undefined })) : [{ name: "", id: active.merchantId ?? "", merchantId: active.merchantId }];
  const reads = useQueries({
    queries: list.map((s) => ({
      queryKey: [COD_ORDERS_KEY, org?._id ?? null, business?._id ?? null, s.merchantId ?? null, "on-hold"],
      queryFn: () => api.get<CodOnHold>(withStore(codOrdersPaths.onHold, s.merchantId)),
      enabled,
      staleTime: 30_000,
      retry: false,
    })),
  });
  return list.map((s, i) => ({ ...s, current: s.merchantId === active.merchantId, q: reads[i]! }));
}

/** The ONE order a link names (`?order=`), read by id so a prepaid or older order that no list holds still opens. Off until `enabled`; a 404 is an answer (gone or not this store's), never retried. */
export function useCodOrder(id: string | null, enabled: boolean) {
  const { store, enabled: on, base } = useScope();
  return useQuery<{ connected: boolean; row: CodOrderRow }>({
    queryKey: [...base, "order", id],
    queryFn: () => api.get<{ connected: boolean; row: CodOrderRow }>(store.path(codOrdersPaths.order(id as string))),
    enabled: on && enabled && !!id,
    staleTime: 30_000,
    retry: false,
  });
}

/** A chip's rows, a page at a time (`fetchNextPage` follows the api's `nextCursor`). */
export function useCodOrdersTable(filter: CodOrdersFilter | null) {
  const { store, enabled, base } = useScope();
  return useInfiniteQuery<CodOrdersTable>({
    queryKey: [...base, "table", filter],
    queryFn: ({ pageParam }) => api.get<CodOrdersTable>(store.path(codOrdersPaths.table(filter as CodOrdersFilter, pageParam as string | null))),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled: enabled && !!filter,
    staleTime: 30_000,
    retry: false,
  });
}

export function useCodWritesStatus() {
  const { store, enabled, base } = useScope();
  return useQuery<CodWritesStatus>({ queryKey: [...base, "writes"], queryFn: () => api.get<CodWritesStatus>(store.path(codOrdersPaths.writes)), enabled, staleTime: 30_000, retry: false });
}

function useRefresh() {
  const qc = useQueryClient();
  const { org, business } = useAuth();
  // ★NOT RETURNED from onSettled: returning the promise would hold the mutation "pending" until every list had re-read
  return () => {
    void qc.invalidateQueries({ queryKey: [COD_ORDERS_KEY, org?._id ?? null, business?._id ?? null] });
  };
}

const failedWords = (e: Error) => e.message || "We couldn't do that just now. Nothing was changed.";

/** Release hold, Cancel order. A refused press comes back as an error carrying the api's own sentence. */
export function useCodOrderAction(kind: "releaseHold" | "cancel") {
  const store = useCodStore();
  const refresh = useRefresh();
  return useMutation<CodWriteAnswer, Error, { id: string; notifyCustomer?: boolean; merchantId?: string }>({
    // `notifyCustomer` is the cancel's "Email the shopper" tick (Shopify sends the email); nothing is sent unless it is true
    // ★A ROW OF ANOTHER STORE NAMES ITS STORE (the all-orders list covers every store); any other press is the cash-on-delivery store's
    mutationFn: ({ id, notifyCustomer, merchantId }) => api.post<CodWriteAnswer>((merchantId ? (p: string) => withStore(p, merchantId) : store.path)(kind === "cancel" ? codOrdersPaths.cancel(id) : codOrdersPaths.releaseHold(id)), kind === "cancel" && notifyCustomer === true ? { notifyCustomer: true } : undefined),
    onSuccess: (a) => toast.success(a.message),
    onError: (e) => toast.error(failedWords(e)),
    onSettled: refresh,
  });
}

/** The pay-online link. `pct` is the percentage the dialog quoted: the api applies nothing if the offer has moved since. The page holds the link it returns (`mutateAsync`). */
export function useMakePayOnlineLink() {
  const store = useCodStore();
  const refresh = useRefresh();
  return useMutation<CodWriteAnswer, Error, { id: string; pct: number; merchantId?: string }>({
    mutationFn: ({ id, pct, merchantId }) => api.post<CodWriteAnswer>((merchantId ? (p: string) => withStore(p, merchantId) : store.path)(codOrdersPaths.payOnlineLink(id)), { pct }),
    onSuccess: (a) => toast.success(a.message),
    onError: (e) => toast.error(failedWords(e)),
    onSettled: refresh,
  });
}

export function useSaveCodSettings() {
  const store = useCodStore();
  const refresh = useRefresh();
  return useMutation<CodWritesStatus, Error, { rtoCostPerParcel?: number | null; askToConfirm?: boolean; holdRisky?: boolean; offerPayOnline?: boolean }>({
    mutationFn: (body) => api.patch<CodWritesStatus>(store.path(codOrdersPaths.writes), body),
    onSettled: refresh,
  });
}
