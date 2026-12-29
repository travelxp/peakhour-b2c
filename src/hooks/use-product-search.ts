"use client";

import { useEffect, useRef, useState } from "react";
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/providers/auth-provider";
import { useActiveStore } from "@/providers/active-store-provider";
import { useCommerceStores } from "@/hooks/use-commerce-stores";
import { resolveActiveStore, storeKeyFor } from "@/lib/commerce-store";
import { ApiError } from "@/lib/api";
import { productSearchApi, understandHeaders, type ProductFilters, type ProductSearchItem } from "@/lib/api/product-search";
import { CREDITS_KEY } from "@/hooks/use-credits";
import { gotNoAnswer } from "@/lib/studio-flow";
import { hasFilters } from "@/lib/product-selector-view";

export const PRODUCT_SEARCH_KEY = "product-search";
export const SEARCH_PAUSE_MS = 300;

function useScope() {
  const { isAuthenticated, org, business } = useAuth();
  return { ready: isAuthenticated && !!org?._id && !!business?._id, businessId: business?._id, key: [org?._id ?? null, business?._id ?? null] as const };
}

/**
 * The store a store-scoped selector (Offers, Campaigns, Ask) reads: they keep `sourceProductId`, which is unique only within a store, so it is always named.
 * Outside the commerce pages there is no picker, so the business's saved (else primary) store is it.
 */
export function useProductStore(): { merchantId?: string; ready: boolean; failed: boolean; retry: () => void } {
  const { businessId } = useScope();
  const active = useActiveStore();
  const stores = useCommerceStores();
  const retry = () => void stores.refetch();
  if (active.store) return { merchantId: active.store.merchantId, ready: true, failed: false, retry };
  let saved: string | null = null;
  try {
    saved = businessId ? localStorage.getItem(storeKeyFor(businessId)) : null;
  } catch {
    /* the primary store is then the answer */
  }
  const { store } = resolveActiveStore(stores.data ?? [], saved);
  return { merchantId: store?.merchantId, ready: stores.data !== undefined, failed: stores.data === undefined && stores.isError, retry };
}

/** A paid press that may have run, by business, store and sentence: pressing again sends the SAME key and price, and an answer nobody saw is used, not bought again. */
const presses = new Map<string, { headers: Record<string, string>; answer?: ProductFilters }>();
export const forgetPresses = (): void => presses.clear();

/** Refusals the api sends with a 5xx after making sure nothing was charged. */
const NOT_STARTED = new Set(["REQUEST_NOT_READ", "ACTION_NOT_PRICED", "LOCK_UNAVAILABLE", "CREDITS_CHECK_FAILED", "NOT_PRICED"]);
/** The press may still be running or may have been charged: its key is kept. */
const mayHaveRun = (e: unknown): boolean =>
  e instanceof ApiError && (e.code === "DUPLICATE_REQUEST" || e.code === "ACT_ALREADY_RUNNING") ? true : gotNoAnswer(e) && !(e instanceof ApiError && NOT_STARTED.has(e.code));

export type ProductSearchStatus = "loading" | "offline" | "error" | "ready";

/**
 * The selector's one read and its one charged act. What is typed is asked once the typing pauses; removing a chip (or the paid read) switches to explicit filters
 * until something is typed again. Nothing is charged unless `understand` is called.
 */
export function useProductSearch({
  enabled = true,
  withPhoto = false,
  watching = false,
  merchantId,
  limit,
}: { enabled?: boolean; withPhoto?: boolean; /** A store import is running: look again until it is done. */ watching?: boolean; merchantId?: string; limit?: number } = {}) {
  const s = useScope();
  const qc = useQueryClient();
  const [query, setQueryText] = useState("");
  const [asked, setAsked] = useState("");
  const [filters, setFilters] = useState<ProductFilters | null>(null);
  const [readNothing, setReadNothing] = useState<string | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setAsked(query.trim()), SEARCH_PAUSE_MS);
    return () => clearTimeout(t);
  }, [query]);

  const search = useInfiniteQuery({
    queryKey: [PRODUCT_SEARCH_KEY, ...s.key, merchantId ?? null, withPhoto, filters ? "filters" : asked, filters],
    queryFn: ({ pageParam }) => productSearchApi.search({ q: asked, ...(filters ? { filters } : {}), withPhoto, merchantId, ...(limit ? { limit } : {}), ...(pageParam ? { after: pageParam } : {}) }),
    initialPageParam: "" as string,
    getNextPageParam: (last) => last.next ?? undefined,
    enabled: enabled && s.ready,
    retry: false,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    // While an import runs, look again; while the paid read is offered, keep its signed price fresh (it lapses in minutes, and a lapsed one is refused).
    refetchInterval: (q) => {
      if (q.state.data?.pages.length !== 1) return false;
      if (watching) return 5000;
      return q.state.data.pages[0]!.understand?.token ? 5 * 60 * 1000 : false;
    },
  });

  // The import just finished: one more read, for what it brought after the last look.
  const watched = useRef(watching);
  const { refetch } = search;
  useEffect(() => {
    if (watched.current && !watching) void refetch();
    watched.current = watching;
  }, [watching, refetch]);

  const first = search.data?.pages[0];
  const items: ProductSearchItem[] = search.data?.pages.flatMap((p) => p.items ?? []) ?? [];
  const currency = first?.currency ?? items.find((i) => i.currency)?.currency;

  // A search that cannot be sent (offline) keeps the old list behind it: say offline, never an empty list.
  const status: ProductSearchStatus =
    search.isPlaceholderData && search.fetchStatus === "paused" ? "offline" : search.data !== undefined ? "ready" : search.isError ? "error" : search.fetchStatus === "paused" ? "offline" : "loading";

  const understood: ProductFilters = filters ?? (asked ? (first?.understood ?? {}) : {});
  const offered = !filters && !!asked && asked === query.trim() && !search.isPlaceholderData && !!first?.leftOver && !!first.understand?.available && readNothing !== asked;
  const pressId = (q: string) => JSON.stringify([...s.key, merchantId ?? null, q]);
  const reading = useMutation({
    mutationFn: async ({ q, token }: { q: string; token?: string }) => {
      const id = pressId(q);
      const press = presses.get(id) ?? { headers: understandHeaders(token) };
      presses.set(id, press);
      if (press.answer) return press.answer;
      try {
        // Kept until a screen takes it: a selector closed before the answer came shows it next time, free.
        press.answer = (await productSearchApi.understand(q, press.headers, merchantId)).understood ?? {};
        return press.answer;
      } catch (e) {
        if (!mayHaveRun(e)) presses.delete(id);
        throw e;
      }
    },
    // ★A press made offline fails at once: a paused press would charge later, when nobody is asking.
    networkMode: "always",
    retry: false,
    onSettled: () => void qc.invalidateQueries({ queryKey: [CREDITS_KEY] }),
  });

  const setQuery = (next: string) => {
    setQueryText(next);
    setFilters(null);
    reading.reset();
  };

  const understand = () => {
    const q = asked;
    reading.mutate(
      // The price on the button and the signed price sent are from the same answer.
      { q, token: first?.understand.token },
      {
        onSuccess: (understood) => {
          presses.delete(pressId(q));
          if (hasFilters(understood)) setFilters({ ...understood, currency });
          else setReadNothing(q);
        },
        // A lapsed or changed price: the search is read again, and with it the price.
        onError: () => void search.refetch(),
      },
    );
  };

  return {
    query,
    setQuery,
    asked,
    // What is on screen is the answer to something else: the sentence is still being typed, or the new filters have not answered yet.
    searching: (!filters && asked !== query.trim()) || search.isPlaceholderData,
    /** A paid read is in flight: the sentence and chips stay as they are, so its answer is not thrown away. */
    locked: reading.isPending,
    pages: search.data?.pages.length ?? 0,
    fetchingMore: search.isFetchingNextPage,
    status,
    items,
    matched: first?.matched,
    total: first?.total,
    understood,
    currency,
    removeFilter: (without: ProductFilters) => setFilters({ ...without, currency }),
    clearAll: () => {
      setQueryText("");
      setAsked("");
      setFilters(null);
      reading.reset();
    },
    refetch: () => void search.refetch(),
    hasMore: search.hasNextPage,
    loadMore: () => void search.fetchNextPage(),
    moreFailed: search.isFetchNextPageError,
    understandOffer: offered ? { peaks: first?.understand.peaks, pending: reading.isPending } : undefined,
    understand,
    understandError: reading.error,
    readNothing: !!asked && readNothing === asked && !filters,
  };
}

/** Names for saved choices (`ids`), and the first page of choices for the page agent, searched by `q`. */
export function useProductNames(ids: string[], merchantId: string | undefined, ready: boolean): Record<string, string> {
  const s = useScope();
  const q = useQuery({
    queryKey: [PRODUCT_SEARCH_KEY, "names", ...s.key, merchantId ?? null, ids],
    queryFn: async () => {
      const chunks: string[][] = [];
      for (let i = 0; i < ids.length; i += 100) chunks.push(ids.slice(i, i + 100));
      return (await Promise.all(chunks.map((c) => productSearchApi.search({ ids: c, merchantId, limit: 100 })))).flatMap((r) => r.items ?? []);
    },
    enabled: s.ready && ready && ids.length > 0,
    retry: false,
    staleTime: 60_000,
  });
  return Object.fromEntries((q.data ?? []).map((p) => [p.sourceProductId, p.title]));
}

export function useProductChoices(query: string, merchantId: string | undefined, ready: boolean): ProductSearchItem[] {
  const s = useScope();
  const q = useQuery({
    queryKey: [PRODUCT_SEARCH_KEY, "choices", ...s.key, merchantId ?? null, query],
    queryFn: async () => (await productSearchApi.search({ q: query, merchantId, limit: 100 })).items ?? [],
    enabled: s.ready && ready,
    retry: false,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });
  return q.data ?? [];
}
