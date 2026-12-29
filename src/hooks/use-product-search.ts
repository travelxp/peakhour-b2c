"use client";

import { useEffect, useState } from "react";
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/providers/auth-provider";
import { productSearchApi, type ProductFilters, type ProductSearchItem } from "@/lib/api/product-search";
import { CREDITS_KEY } from "@/hooks/use-credits";
import { hasFilters } from "@/lib/product-selector-view";

export const PRODUCT_SEARCH_KEY = "product-search";
export const SEARCH_PAUSE_MS = 300;

function useScope() {
  const { isAuthenticated, org, business } = useAuth();
  return { ready: isAuthenticated && !!org?._id && !!business?._id, key: [org?._id ?? null, business?._id ?? null] as const };
}

export type ProductSearchStatus = "loading" | "offline" | "error" | "ready";

/**
 * The selector's one read and its one charged act. What is typed is asked once the typing pauses; removing a chip (or the paid read) switches to explicit filters
 * until something is typed again. Nothing is charged unless `understand` is called.
 */
export function useProductSearch({ enabled = true, withPhoto = false, watching = false }: { enabled?: boolean; withPhoto?: boolean; /** A store import is running: look again until it is done. */ watching?: boolean } = {}) {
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
    queryKey: [PRODUCT_SEARCH_KEY, ...s.key, withPhoto, filters ? "filters" : asked, filters],
    queryFn: ({ pageParam }) => productSearchApi.search({ q: asked, ...(filters ? { filters } : {}), withPhoto, ...(pageParam ? { after: pageParam } : {}) }),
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

  const first = search.data?.pages[0];
  const items: ProductSearchItem[] = search.data?.pages.flatMap((p) => p.items ?? []) ?? [];
  const currency = first?.currency ?? items.find((i) => i.currency)?.currency;

  // A search that cannot be sent (offline) keeps the old list behind it: say offline, never an empty list.
  const status: ProductSearchStatus =
    search.isPlaceholderData && search.fetchStatus === "paused" ? "offline" : search.data !== undefined ? "ready" : search.isError ? "error" : search.fetchStatus === "paused" ? "offline" : "loading";

  const understood: ProductFilters = filters ?? (asked ? (first?.understood ?? {}) : {});
  const offered = !filters && !!asked && asked === query.trim() && !search.isPlaceholderData && !!first?.leftOver && !!first.understand?.available && readNothing !== asked;
  const reading = useMutation({
    mutationFn: ({ q, token }: { q: string; token?: string }) => productSearchApi.understand(q, token),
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
        onSuccess: (r) => {
          if (hasFilters(r.understood ?? {})) setFilters(r.understood);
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
    searching: !filters && (asked !== query.trim() || search.isPlaceholderData),
    status,
    items,
    matched: first?.matched,
    total: first?.total,
    understood,
    currency,
    removeFilter: (without: ProductFilters) => setFilters(without),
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

/** Names for ids chosen before this page was opened (the search's first page: there is no lookup by id). */
export function useProductNames(ids: string[]): Record<string, string> {
  const s = useScope();
  const q = useQuery({
    queryKey: [PRODUCT_SEARCH_KEY, "names", ...s.key],
    queryFn: () => productSearchApi.search({ limit: 100 }),
    enabled: s.ready && ids.length > 0,
    retry: false,
    staleTime: 60_000,
  });
  return Object.fromEntries((q.data?.items ?? []).map((p) => [p.sourceProductId, p.title]));
}
