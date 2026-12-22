"use client";

import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { creativeApi, type MemoryPage, type MemoryTrends } from "@/lib/api/creative";
import { useAuth } from "@/providers/auth-provider";

export const MEMORY_KEY = "studio-memory";
/** Its own prefix: the trends are one object, not pages, so the lines' cache patches (which name {@link MEMORY_KEY}) must never match them. */
export const MEMORY_TRENDS_KEY = "studio-memory-trends";

/**
 * What Studio has learned about this business: free, read-only here. The lines come a page at a time by the api's cursor (`next`), so nothing is
 * cut off at a fixed number; everything else on the page is the first page's. Mutations name {@link MEMORY_KEY} to refresh it.
 */
export function useMemory() {
  const { isAuthenticated, org, business } = useAuth();
  return useInfiniteQuery<MemoryPage, Error, { pages: MemoryPage[] }, unknown[], string | undefined>({
    queryKey: [MEMORY_KEY, org?._id ?? null, business?._id ?? null],
    queryFn: ({ pageParam }) => (pageParam ? creativeApi.memoryLines(pageParam) : creativeApi.memory()),
    initialPageParam: undefined,
    getNextPageParam: (last) => last.next || undefined,
    enabled: isAuthenticated && !!org?._id && !!business?._id,
    staleTime: 30_000,
    retry: false,
  });
}

/**
 * "Is it getting better?" for a picked window, on its OWN query: a window the api refuses (too long, malformed) or a slow one costs only that section, never the taste lines
 * or the rules, and picking another window does not reload them. The previous window's tiles stay (dimmed by `isPlaceholderData`) while the next one loads.
 * It asks for one line only: the trends are what it is for.
 */
export function useMemoryTrends(window: { from: string; to: string }) {
  const { isAuthenticated, org, business } = useAuth();
  return useQuery<MemoryTrends>({
    queryKey: [MEMORY_TRENDS_KEY, org?._id ?? null, business?._id ?? null, window.from, window.to],
    queryFn: async () => (await creativeApi.memory({ from: window.from, to: window.to, limit: 1 })).trends,
    // The last window's tiles stay while the next loads, but only for the SAME org and business: another business's figures are never shown under this one's name.
    placeholderData: (previous, previousQuery) => (previousQuery?.queryKey[1] === (org?._id ?? null) && previousQuery?.queryKey[2] === (business?._id ?? null) ? previous : undefined),
    enabled: isAuthenticated && !!org?._id && !!business?._id,
    staleTime: 30_000,
    retry: false,
  });
}
