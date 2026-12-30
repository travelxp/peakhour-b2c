"use client";

import { PeaksText } from "@/components/peaks/peaks-text";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useLocale } from "@/hooks/use-locale";
import { EVERY_INTERVAL, peaksChange, type MerchantPriceChange } from "@/lib/price-change";
import { safeMoney } from "@/lib/subscription-copy";
import { formatInBusinessZone } from "@/lib/zoned-format";
import type { CancelOffer } from "./price-change-notice";

function Side({ title, price, peaks }: { title: string; price: string; peaks: string | null }) {
  return (
    <section aria-label={title} className="grid content-start gap-1 rounded-lg border p-3">
      <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
      <p className="font-semibold tabular-nums">{price}</p>
      {peaks ? (
        <p>
          <PeaksText>{peaks}</PeaksText>
        </p>
      ) : null}
    </section>
  );
}

function Names({ title, names }: { title: string; names: string[] }) {
  if (names.length === 0) return null;
  return (
    <div>
      <h3 className="font-semibold">{title}</h3>
      <ul className="mt-1 list-disc pl-[18px]">
        {names.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
    </div>
  );
}

/** "See what changes": the plan today beside the plan from the day, with the api's amounts and feature names. */
export function PriceChangeCompare({ change, open, onOpenChange, cancel }: { change: MerchantPriceChange; open: boolean; onOpenChange: (open: boolean) => void; cancel?: CancelOffer }) {
  const { formatNumber } = useLocale();
  const price = (amount: number) => `${safeMoney(amount, change.currency, formatNumber)} ${EVERY_INTERVAL[change.interval]}`;
  const peaks = peaksChange(change);
  const perMonth = (n: number) => `${formatNumber(n)} Peaks a month`;
  // the api's day in the business's zone, written as its headline writes it
  const day = formatInBusinessZone(change.effectiveAt, "en-GB", { day: "numeric", month: "long" }, change.timeZone);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{change.planName}</DialogTitle>
          <DialogDescription>{change.headline}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 text-sm">
          <div className="grid gap-3 sm:grid-cols-2">
            <Side title="Today" price={price(change.fromAmount)} peaks={peaks ? perMonth(peaks.from) : null} />
            <Side title={day ? `From ${day}` : "After the change"} price={price(change.toAmount)} peaks={peaks ? perMonth(peaks.to) : null} />
          </div>
          <Names title="New in your plan" names={change.newFeatures} />
          <Names title="No longer in your plan" names={change.removedFeatures} />
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          {cancel ? (
            <Button variant="ghost" onClick={cancel.open}>
              {cancel.label}
            </Button>
          ) : null}
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
