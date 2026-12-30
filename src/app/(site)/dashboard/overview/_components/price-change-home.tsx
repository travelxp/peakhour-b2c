"use client";

import dynamic from "next/dynamic";
import { usePriceChange } from "@/hooks/use-price-change";
import { chunkOrNothing } from "@/lib/lazy-chunk";

// Home is near its bundle limit, and most days nothing is changing: the notice loads only when there is one.
const Notice = dynamic(chunkOrNothing(() => import("@/components/billing/price-change-notice").then((m) => m.PriceChangeNotice)), { ssr: false });

/** Home's copy of the price-change notice. ★A failed read shows nothing here (it must not break Home); the plan page says it and offers a retry. */
export function PriceChangeHome() {
  const { data, refetch } = usePriceChange();
  return data ? <Notice key={data.id} change={data} onChanged={() => void refetch()} /> : null;
}
