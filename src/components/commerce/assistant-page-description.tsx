"use client";

import { StatusPill } from "@/components/console/status-pill";
import { useAssistantWhere } from "@/hooks/use-commerce-console";
import { useWaOrderOnlyOn } from "@/hooks/use-desk-settings";
import { onForShoppers } from "@/lib/assistant-tabs";

/**
 * The Shopper assistant page's description, with whether it is on for shoppers. WhatsApp is named only once the settings have answered that "Order messages only"
 * is off. The pill reads the same status as the "Where it's on" tab and is not drawn until that status has been read.
 */
export function AssistantPageDescription() {
  const onWhatsapp = useWaOrderOnlyOn() === false;
  const where = useAssistantWhere();
  const on = onForShoppers(where.data);
  return (
    <>
      Answers shoppers {onWhatsapp ? "on your store and on WhatsApp" : "on your store"}, from your products and your policies. Ask it anything a shopper might, in any language. It only states facts from your catalog and your
      policies.
      {on ? (
        <>
          {" "}
          <StatusPill tone={on.tone}>{on.text}</StatusPill>
        </>
      ) : null}
    </>
  );
}
