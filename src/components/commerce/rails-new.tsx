"use client";

import { Button } from "@/components/ui/button";
import { useRails } from "@/hooks/use-commerce-rails";
import { useNoStore } from "@/components/commerce/store-required";
import { useFeature } from "@/hooks/use-feature";
import { useCommerceAccess } from "@/hooks/use-can-decide-prices";

/**
 * The header's "New rail" (Commerce > Smart rails). Building a rail is the Shopify app's own Add a Smart Rail flow (one engine, one flow), so this opens it in
 * the merchant's Shopify admin. Drawn only when the plan has Commerce (the same check the page's gate makes), for an owner or admin on a Shopify store, and only when the link could be built: no dead button.
 */
export function NewRailButton() {
  const commerce = useFeature("commerce.nav");
  const noStore = useNoStore();
  // ★no read goes out where the page would not send one: not without Commerce on the plan, not for a business with no store
  const q = useRails(commerce.allowed && !noStore);
  const access = useCommerceAccess();
  const url = q.data?.newRailUrl;
  if (!commerce.allowed || !q.data?.supported || !q.data.canDecide || !access.canDecide || !url) return null;
  return (
    <Button asChild>
      <a href={url} target="_blank" rel="noreferrer">New rail<span className="sr-only"> (opens in your Shopify admin)</span></a>
    </Button>
  );
}
