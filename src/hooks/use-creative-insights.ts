"use client";

import { useMutation, useQueries } from "@tanstack/react-query";
import { growthApi, type CreativeInsight } from "@/lib/api/growth";

const CHUNK = 50;

/** Placement previews and the Getting tired signal for the creatives on screen, asked in chunks of the api's limit (50). Free. */
export function useCreativeInsights(ids: readonly string[]) {
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += CHUNK) chunks.push(ids.slice(i, i + CHUNK));
  const results = useQueries({
    queries: chunks.map((chunk) => ({ queryKey: ["growth-creatives", "insights", chunk.join(",")], queryFn: () => growthApi.creativeInsights(chunk), staleTime: 5 * 60 * 1000 })),
  });
  const items: Record<string, CreativeInsight> = {};
  for (const r of results) if (r.data) Object.assign(items, r.data.items);
  const first = results[0]?.data;
  return { items, traits: first?.traits ?? null, isError: results.some((r) => r.isError), isPending: results.some((r) => r.isPending), refetch: () => results.forEach((r) => void r.refetch()) };
}

/** What the best ads have in common. Charged: the caller sends the receipt of the price it showed. */
export function useCreativeTraits() {
  return useMutation({ mutationFn: (quoteToken?: string) => growthApi.creativeTraits(quoteToken) });
}
