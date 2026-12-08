"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { metaAdsApi, type MetaTargetingKind } from "@/lib/api/meta-ads";

export const TARGETING_SEARCH_DEBOUNCE_MS = 300;
/** The api takes 1 to 100 characters. */
export const TARGETING_SEARCH_MIN = 2;

/**
 * RG-M-08: searches Meta's targeting catalogue as you type. The words are held back until typing pauses, and the result is cached by kind and words,
 * so going back to an earlier word costs no call. Nothing is asked for under two characters.
 */
export function useMetaTargetingSearch(kind: MetaTargetingKind, typed: string) {
  const [q, setQ] = React.useState("");
  React.useEffect(() => {
    const t = setTimeout(() => setQ(typed.trim().slice(0, 100)), TARGETING_SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [typed]);
  const ready = q.length >= TARGETING_SEARCH_MIN;
  const query = useQuery({
    queryKey: ["meta-targeting-search", kind, q],
    queryFn: () => metaAdsApi.searchTargeting(kind, q).then((r) => { return r.items; }),
    enabled: ready,
    staleTime: 5 * 60_000,
    retry: false,
  });
  return { query, q, ready, waiting: typed.trim() !== q };
}
