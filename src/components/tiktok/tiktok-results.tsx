"use client";

import Link from "next/link";
import { TikTokInsights } from "@/components/tiktok/tiktok-insights";
import { TikTokStatusList } from "@/components/tiktok/tiktok-status-list";
import { useTikTokAvailable, useTikTokInsights, useTikTokItems } from "@/hooks/use-tiktok-content";
import { ApiError } from "@/lib/api";
import { TIKTOK_PATH } from "@/lib/tiktok-content-view";

/**
 * TikTok on Results: the account's numbers and its videos' views and likes, read live from TikTok (TikTokInsights draws nothing when TikTok is
 * not connected), then every post and where it stands. Draws nothing unless TikTok is available for this org. A post that TikTok has not taken
 * yet reads "Waiting for TikTok approval", never as published.
 */
export function TikTokResults() {
  const { available } = useTikTokAvailable();
  const items = useTikTokItems(available);
  const list = items.data?.items ?? [];
  // The same cache entry TikTokInsights reads: no second call.
  const insights = useTikTokInsights(available);
  const notConnected = insights.error instanceof ApiError && insights.error.code === "NOT_CONNECTED";
  if (!available || (notConnected && list.length === 0)) return null;
  return (
    <section aria-labelledby="results-tiktok" className="mb-6 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="results-tiktok" className="text-sm font-semibold">
          TikTok
        </h2>
        <Link href={TIKTOK_PATH} className="text-sm font-medium underline underline-offset-4">
          Open TikTok
        </Link>
      </div>
      <TikTokInsights />
      {list.length > 0 ? <TikTokStatusList items={list} /> : null}
    </section>
  );
}
