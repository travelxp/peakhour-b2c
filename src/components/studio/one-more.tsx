"use client";

import { canMakePictures } from "@/lib/studio-flow";
import { useState } from "react";
import { toast } from "sonner";
import { QuotedStep, type QuotedTweak } from "@/components/studio/tweak-panel";
import { usePeaksLeft } from "@/components/studio/studio-quote";
import { usePress, usePressQuote } from "@/hooks/use-studio-flow";
import { useStudioAvailability } from "@/hooks/use-studio";
import { STUDIO_COPY } from "@/lib/studio-copy";
import { receiptsOf, studioRefusal, type StudioRefusal } from "@/lib/studio-flow";

/**
 * "Make one more preview" (UX spec S7), or "Make 2 more like this" (`count` 2: the api quotes and charges two at the same per-preview price): a quoted press of one unit, so it shows its own price and waits for a confirm. Off (with "Coming
 * soon") while previews are not available; a refusal is written inside the step and nothing is charged.
 */
export function OneMore({ id, canMake, count = 1, whole = false }: { id: string; canMake: boolean; count?: 1 | 2; /** A picture with no product. */ whole?: boolean }) {
  const [open, setOpen] = useState(false);
  const [off, setOff] = useState(false);
  const [refusal, setRefusal] = useState<StudioRefusal | undefined>();
  const availability = useStudioAvailability();
  const left = usePeaksLeft();
  const press = usePress();
  const quote = usePressQuote(id, "more", count === 1 ? undefined : count, open);
  if (!canMake) return null;
  const q: QuotedTweak = {
    available: canMakePictures(availability.capabilities, whole) && !off && !quote.notReleased,
    open,
    onOpen: () => setOpen(true),
    onCancel: () => {
      setOpen(false);
      setRefusal(undefined);
    },
    onClearRefusal: () => setRefusal(undefined),
    onConfirm: () => {
      setRefusal(undefined);
      press.mutate(
        { id, kind: "more", ...(count > 1 ? { count } : {}), receipts: receiptsOf(quote.quote) },
        {
          onSuccess: () => {
            setOpen(false);
            toast.success(STUDIO_COPY.tweak.started);
          },
          onError: (e) => {
            const r = studioRefusal(e, "Making previews");
            if (r.tone === "not_released") setOff(true);
            else setRefusal(r);
          },
        },
      );
    },
    quote: {
      state: quote.quote ? "quote" : quote.unavailable ? "unavailable" : "loading",
      peaks: quote.quote?.totalPeaks,
      onRetry: () => void quote.refetch(),
    },
    left,
    pending: press.isPending,
    refusal,
  };
  return (
    <div className="max-w-sm">
      <QuotedStep title={count === 1 ? STUDIO_COPY.creative.makeOneMore : STUDIO_COPY.creative.makeTwoMore} hint={STUDIO_COPY.quote.chargedOnlyIfItWorks} q={q} />
    </div>
  );
}
