"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChunkFailedDialog, chunkOr } from "@/lib/lazy-chunk";
import { Button } from "@/components/ui/button";
import { useStudioNoPlan, WhyTheseSizes, type QuoteBlockState } from "@/components/studio/studio-quote";
import { useFinalPrice } from "@/hooks/use-final-price";
import { useShortlist, useStudioAbilities } from "@/hooks/use-studio-flow";
import { useStudioAvailability } from "@/hooks/use-studio";
import { shownPeaks } from "@/lib/studio-peaks";
import { STUDIO_COPY } from "@/lib/studio-copy";
import { isEligibleForFinal, MAX_FINALS_PER_PRESS, STUDIO_PATHS } from "@/lib/studio-flow";
import { PeaksAmount } from "@/components/peaks/peaks-text";

const S = STUDIO_COPY.shortlist;

// ★A chunk that is gone (a deploy under an open tab) never takes the dashboard down: the press says so.
const Sheet = dynamic(chunkOr(() => import("@/components/studio/make-final-sheet").then((m) => m.MakeFinalSheet), ChunkFailedDialog), { ssr: false });

/** The choose sheet as every screen mounts it: loaded at its first opening, and left mounted so that closing it is drawn. */
export function MakeFinalSheet(props: React.ComponentProps<typeof import("@/components/studio/make-final-sheet").MakeFinalSheet>) {
  const [opened, setOpened] = useState(props.open);
  if (props.open && !opened) setOpened(true);
  return opened ? <Sheet {...props} /> : null;
}

/** A value that follows `value` after it has held still for `ms` (the bar's price is asked 300 ms after the count settles). */
function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export interface MakeFinalBarViewProps {
  count: number;
  /** "coming_soon": the count still shows, the button reads "Final opens soon" (off) and there is no price. "unknown": still being read: no price, no claim. */
  final: "on" | "coming_soon" | "unknown";
  quote: { state: QuoteBlockState; peaks?: number; free?: boolean };
  canMake: boolean;
  onMake: () => void;
}

/**
 * The Make final bar (UX spec S9): "{n} shortlisted" (a link to the Shortlist), the price with the "Why these sizes?" help, and Make final.
 * A sticky bar above the tab bar on a phone. While final is not available it shows the count and "Final opens soon", never a price.
 */
export function MakeFinalBarView({ count, final, quote, canMake, onMake }: MakeFinalBarViewProps) {
  // A1: no active plan: no price on the bar and Make is held (a free step keeps its word and its button).
  const noPlan = useStudioNoPlan() && !quote.free;
  return (
    <div
      role="region"
      aria-label={S.makeFinal}
      data-slot="studio-make-final-bar"
      className="fixed inset-x-0 bottom-[calc(56px+env(safe-area-inset-bottom))] z-30 border-t bg-background px-3 py-2 shadow-[0_-4px_12px_rgba(0,0,0,0.06)] md:bottom-0 md:start-(--sidebar-width,0px)"
    >
      <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
        <div className="min-w-0">
          <Link href={STUDIO_PATHS.shortlist} className="text-sm font-semibold underline-offset-2 hover:underline">
            {S.barCount(count)}
          </Link>
          {final === "on" && quote.state === "quote" && !noPlan && (
            <p className="flex items-center text-sm text-muted-foreground">
              {quote.free ? STUDIO_COPY.quote.free : <PeaksAmount>{`${shownPeaks(quote.peaks ?? 0)} Peaks`}</PeaksAmount>}
              <WhyTheseSizes />
            </p>
          )}
          {final === "on" && quote.state === "loading" && (
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {STUDIO_COPY.quote.loading}
            </p>
          )}
          {final === "on" && quote.state === "unavailable" && <p className="text-sm text-muted-foreground">{STUDIO_COPY.quote.unavailable}</p>}
        </div>
        <Button type="button" className="h-12 min-w-36" disabled={final !== "on" || !canMake || noPlan} onClick={onMake}>
          {final === "coming_soon" ? S.finalSoon : S.makeFinal}
        </Button>
      </div>
      {!canMake && final === "on" && <p className="mx-auto mt-1 max-w-3xl text-xs text-muted-foreground">{STUDIO_COPY.refusal.askAnEditorToMake}</p>}
    </div>
  );
}


/**
 * Everything the Make final bar and its choose sheet need: the shortlist, the capability, the quotes and the press. One component so the bar
 * and the Shortlist page's button can open the same sheet and the count and price never disagree.
 */
export function useMakeFinalFlow() {
  const shortlist = useShortlist();
  const availability = useStudioAvailability();
  const { canMake } = useStudioAbilities();
  const eligible = (shortlist.data?.items ?? []).filter(isEligibleForFinal);
  const caps = availability.capabilities.final;
  const [offNow, setOffNow] = useState(false);
  const final: "on" | "coming_soon" | "unknown" = availability.loading ? "unknown" : caps === "on" && !offNow ? "on" : "coming_soon";
  // The bar's price: asked once the count has settled, only while the bar is on screen.
  const settled = useDebounced(eligible.length, 300);
  const barOn = final === "on" && canMake && eligible.length > 0 && settled === eligible.length;
  const barQuote = useFinalPrice(eligible.slice(0, MAX_FINALS_PER_PRESS), barOn);
  return { shortlist, eligible, final, canMake, setOffNow, barQuote, loadingAvailability: availability.loading };
}

/**
 * The Make final bar, mounted once by the Studio layout (UX spec S9). It is on screen only when something is waiting to be made final, and
 * never over the plan screen, which has its own price and button. The price is asked of the bar while it is on screen.
 */
export function MakeFinalBar() {
  const pathname = usePathname();
  const flow = useMakeFinalFlow();
  const [open, setOpen] = useState(false);
  // The plan screen has its own price and button, and the batch grid has its own bar for its approved ones.
  const onPlan = pathname.startsWith("/dashboard/studio/new") || pathname.startsWith("/dashboard/studio/batches");
  // The Shortlist page carries its own "Make final" with its price, so a second bar would be the "two make-final bars" the redesign removes.
  const onShortlist = pathname.startsWith("/dashboard/studio/shortlist");
  // The simple Make page has its own two priced buttons and no third.
  const onSimple = pathname === "/dashboard/studio";
  // ★An open sheet stays when nothing is left to make: it is saying why.
  const waiting = flow.eligible.length > 0;
  if (onPlan || onShortlist || onSimple || (!waiting && !open)) return null;
  const quote = flow.barQuote;
  return (
    <>
      {waiting && (
        <>
          <div aria-hidden="true" className="h-24 md:h-20" />
          <MakeFinalBarView
            count={flow.eligible.length}
            final={flow.final}
            quote={{
              state: quote.quote ? "quote" : quote.unavailable ? "unavailable" : "loading",
              peaks: quote.quote?.peaks,
              free: quote.quote?.free,
            }}
            canMake={flow.canMake}
            onMake={() => setOpen(true)}
          />
        </>
      )}
      <MakeFinalSheet open={open} onOpenChange={setOpen} items={flow.eligible} onNotReleased={() => flow.setOffNow(true)} />
    </>
  );
}
