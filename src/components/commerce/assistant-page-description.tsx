"use client";

import { useWaOrderOnlyOn } from "@/hooks/use-desk-settings";

/** The Shopper assistant page's description. WhatsApp is named only once the settings have answered that "Order messages only" is off. */
export function AssistantPageDescription() {
  const onWhatsapp = useWaOrderOnlyOn() === false;
  return (
    <>
      This is the same catalog-grounded assistant that answers {onWhatsapp ? "your customers on WhatsApp" : "shoppers on your store"}, running against your connected store. Ask it anything a shopper might — in any language. It only states facts from your
      real product catalog.
    </>
  );
}
