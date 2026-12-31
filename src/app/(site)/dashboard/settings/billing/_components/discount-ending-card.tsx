import { CalendarDays } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import type { BillingSummary } from "@/hooks/use-billing-summary";
import { endingNotice } from "@/lib/discount-ending";

/** "Before it ends" (owner-approved 2026-12-30): shown from the first day of a discount that ends, soonest first. A discount for life shows nothing. */
export function DiscountEndingCards({ summary }: { summary: BillingSummary | undefined }) {
  const lines = (summary?.products ?? [])
    .flatMap((p) => (p.discountEnds ? [{ key: `${p.productKey ?? ""}|${p.discountEnds.on}`, ends: p.discountEnds }] : []))
    .sort((a, b) => a.ends.on.localeCompare(b.ends.on));
  return (
    <>
      {lines.map(({ key, ends }) => {
        const words = endingNotice(ends);
        return words ? (
          <Card key={key}>
            <CardContent className="flex items-start gap-3">
              <CalendarDays className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden />
              <div className="min-w-0">
                <p className="text-sm font-medium">{words.title}</p>
                <p className="text-sm text-muted-foreground">{words.text}</p>
              </div>
            </CardContent>
          </Card>
        ) : null;
      })}
    </>
  );
}
