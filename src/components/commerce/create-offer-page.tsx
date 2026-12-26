"use client";

import { Suspense, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CommerceGate } from "@/components/commerce/commerce-states";
import { StoreRequired } from "@/components/commerce/store-required";
import { OfferComposer } from "@/components/commerce/offers-composer";
import { LoadingState } from "@/components/console/page-states";
import { cleanSay } from "@/lib/offer-say";

/** The body of "Create an offer": the one composer, behind the same store gate as Offers. */
export function CreateOfferPage() {
  return (
    <CommerceGate name="Offers">
      <StoreRequired what="Offers">
        <Suspense fallback={<LoadingState shape="form" label="Loading" />}>
          <SaidComposer />
        </Suspense>
      </StoreRequired>
    </CommerceGate>
  );
}

function SaidComposer() {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  // ★A STARTING SENTENCE (`?say=`, from Home's offer ideas, 2026-12-23): kept here, then taken out of the address, so a reload does not refill a box the merchant emptied and the sentence is not left in history.
  // It fills the box and sends nothing. A newer `say` replaces the kept one (the composer is keyed by it, so it starts from the new sentence).
  const sayParam = params?.get("say") ?? null;
  const [say, setSay] = useState(() => cleanSay(sayParam));
  // a newer `say` is taken while rendering (React's "adjust state when a prop changes"), not in the effect
  const [seenSay, setSeenSay] = useState(sayParam);
  if (sayParam !== null && sayParam !== seenSay) {
    setSeenSay(sayParam);
    setSay(cleanSay(sayParam));
  }
  const query = params?.toString() ?? "";
  useEffect(() => {
    if (sayParam === null) return;
    const next = new URLSearchParams(query);
    next.delete("say");
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [sayParam, query, pathname, router]);
  return <OfferComposer key={say} initialText={say} />;
}
