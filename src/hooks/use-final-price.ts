"use client";

import { useFinalQuote, usePressQuote } from "@/hooks/use-studio-flow";
import type { ShortlistItem } from "@/lib/api/creative-studio";
import { wordsStuck } from "@/lib/studio-stuck";

export type PriceItem = Pick<ShortlistItem, "creativeId" | "previewId" | "ad">;

function useResetPrice(items: PriceItem[], enabled: boolean) {
  // ★Not an ad whose words did not fit: they are open already, and nothing is paid to set them again.
  const reset = items.filter((i) => i.ad?.needsReset && !wordsStuck(i.ad));
  const first = reset[0];
  const q = usePressQuote(first?.creativeId, "open_words", undefined, enabled && !!first, undefined, first?.previewId);
  return {
    count: reset.length,
    peaks: reset.length === 0 ? 0 : q.quote ? q.quote.totalPeaks * reset.length : undefined,
    token: reset.length > 0 ? q.quote?.main.token : undefined,
    unavailable: reset.length > 0 && q.unavailable,
  };
}

/** The finals' price with the words' price added. No figure until both are known. */
function withReset(base: ReturnType<typeof useFinalQuote>, reset: ReturnType<typeof useResetPrice>) {
  if (reset.count === 0) return { quote: base.quote, unavailable: base.unavailable };
  const quote = base.quote && reset.peaks !== undefined ? { ...base.quote, peaks: (base.quote.free ? 0 : base.quote.peaks) + reset.peaks, free: false } : undefined;
  return { quote, unavailable: base.unavailable || reset.unavailable };
}

/** ★Every price of making ads final, words included where they are set again. The one way a screen asks it. */
export function useFinalPrice(items: PriceItem[], enabled: boolean) {
  const finals = useFinalQuote(items.length, enabled && items.length > 0);
  const reset = useResetPrice(items, enabled);
  return { ...withReset(finals, reset), finals, reset };
}
