"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { PriceButton } from "@/components/console/price-button";
import { ErrorState } from "@/components/console/page-states";
import { ChannelLogo } from "@/components/console/channel-logo";
import { useRoleNote } from "@/hooks/use-role-abilities";
import { recommendPlatforms, type PlatformFitBand } from "@/lib/api/repurpose";
import { channelName } from "@/lib/channel-catalogue";
import { Skeleton } from "@/components/ui/skeleton";
import type { ReusedPost } from "@/lib/api/newsletter-page";

interface Quote {
  channels: Array<{ channel: string; kind: "post" | "article" | "none"; pieces: number; peaks: number }>;
  totalPeaks: number;
}

const FIT: Record<PlatformFitBand, string> = { green: "Good fit", amber: "Could work", grey: "Not a fit" };

/** Peaks are shown to the nearest 5, rounded up (the writers' rows already are; this keeps a odd row from showing an off-5 figure). */
const up5 = (n: number): number => (n <= 0 ? 0 : Math.ceil(n / 5) * 5);

/**
 * "Where to use it next": every connected channel with how well the issue fits, why, and what writing for it costs, then one button that opens the writing sheet.
 * Checking the fit is free (a rules read, no model). The channel an issue was already used on says "Used" instead of the fit, and is not offered again by the button.
 * Nothing is posted: the sheet shows each version first, and charges only when a person presses Write there.
 */
export function ReuseNext({ draftId, reused, onWrite }: { draftId: string; reused: ReusedPost[]; onWrite: () => void }) {
  const note = useRoleNote("edit", "reuse an issue");
  const fit = useQuery({ queryKey: ["newsletter-fit", draftId], queryFn: () => recommendPlatforms({ type: "draft", draftId }), staleTime: 10 * 60_000, retry: false });
  const channels = fit.data?.recommendations ?? [];
  const keys = channels.map((c) => c.channel).join(",");
  const quote = useQuery({
    queryKey: ["newsletter-fit-quote", keys],
    queryFn: () => api.get<Quote>("/v1/content/repurpose/quote", { platforms: keys }),
    enabled: keys !== "",
    staleTime: 60_000,
    retry: false,
  });
  const used = new Set(reused.filter((r) => r.state !== "waiting").map((r) => r.channel));
  const priceOf = (ch: string): number | null => {
    const p = quote.data?.channels.find((c) => c.channel === ch);
    return p && p.kind !== "none" ? up5(p.peaks) : null;
  };
  const pick = channels.filter((c) => c.band === "green" && !used.has(c.channel));
  const pickTotal = quote.data ? pick.reduce((t, c) => t + (priceOf(c.channel) ?? 0), 0) : null;

  return (
    <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5" aria-labelledby="nl-next-use">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="nl-next-use" className="font-display text-[0.9375rem] font-semibold">Where to use it next</h2>
        <span className="text-micro text-muted-foreground">checking the fit is free</span>
      </div>
      {fit.isPending ? (
        <div className="space-y-2" aria-busy="true"><Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-full" /></div>
      ) : fit.isError ? (
        <ErrorState what="which channels fit" reason="Nothing was written or charged." onRetry={() => void fit.refetch()} />
      ) : channels.length === 0 ? (
        <div className="text-sm">
          <p className="font-medium">No channels connected</p>
          <p className="text-muted-foreground">Connect one to reuse this issue. A connected blog shows here too, as an article with its own price.</p>
          <Button asChild variant="outline" size="sm" className="mt-2"><Link href="/dashboard/integrations">Connected accounts</Link></Button>
        </div>
      ) : (
        <>
          <ul className="flex flex-col divide-y">
            {channels.map((c) => {
              const price = priceOf(c.channel);
              const isUsed = used.has(c.channel);
              return (
                <li key={c.channel} className="flex flex-wrap items-center gap-3 py-2">
                  <ChannelLogo channel={c.channel} showName label={channelName(c.channel)} className="w-28 shrink-0" />
                  <p className="min-w-0 flex-1 text-sm text-muted-foreground">{c.rationale}</p>
                  <span className="text-sm font-medium">{isUsed ? "Used" : FIT[c.band]}</span>
                  <span className="w-20 text-right text-micro text-muted-foreground">{price === null ? (quote.isError ? "No price" : quote.isPending ? "…" : "") : `${price} Peaks`}</span>
                </li>
              );
            })}
          </ul>
          {quote.isError ? <p role="alert" className="text-sm text-destructive">Couldn&apos;t get the price, so nothing can be written yet. <button type="button" className="underline" onClick={() => void quote.refetch()}>Try again</button></p> : null}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <PriceButton onClick={onWrite} disabled={note !== null || pick.length === 0 || pickTotal === null} title={note ?? undefined} price={pickTotal ?? undefined}>
              {pick.length === 1 ? "Write 1 version" : `Write ${pick.length} versions`}
            </PriceButton>
            <p className="text-micro text-muted-foreground">Nothing is posted. You check each version first.{pick.length === 0 && channels.length > 0 ? " No channel is a good fit that you have not used; you can still pick any in the sheet." : ""}</p>
          </div>
          {pick.length === 0 ? (
            <Button variant="outline" size="sm" className="self-start" onClick={onWrite} disabled={note !== null}>Choose channels</Button>
          ) : null}
        </>
      )}
    </section>
  );
}
