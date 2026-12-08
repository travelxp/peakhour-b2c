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
  // The words as the api takes them (1 to 100 characters): compared and sent in this form, so a longer paste never waits for a value it will not become.
  const live = typed.trim().slice(0, 100);
  React.useEffect(() => {
    const t = setTimeout(() => setQ(live), TARGETING_SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [live]);
  const liveReady = live.length >= TARGETING_SEARCH_MIN;
  const ready = liveReady && q.length >= TARGETING_SEARCH_MIN;
  const query = useQuery({
    queryKey: ["meta-targeting-search", kind, q],
    queryFn: () => metaAdsApi.searchTargeting(kind, q),
    enabled: q.length >= TARGETING_SEARCH_MIN,
    staleTime: 5 * 60_000,
    retry: false,
  });
  return { query, q, ready, liveReady, waiting: live !== q };
}
