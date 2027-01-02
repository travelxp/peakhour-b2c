"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useCreditsRateCard } from "@/hooks/use-credits";
import { shopperChargesCopy, shopperReplyPeaks } from "@/lib/charge-record";

/** An honest paragraph about the charges nobody pressed a button for (a shopper writing to the chat). The lines themselves are on Every charge. */
export function ShopperChargesCard() {
  const rateCard = useCreditsRateCard();
  const shopper = shopperChargesCopy(shopperReplyPeaks(rateCard.data?.useCases));
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">{shopper.heading}</CardTitle>
        <CardDescription className="mt-1">{shopper.body}</CardDescription>
      </CardHeader>
      <CardContent className="pt-0 text-sm text-muted-foreground">{shopper.control}</CardContent>
    </Card>
  );
}
