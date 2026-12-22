"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/providers/auth-provider";
import { STUDIO_FEATURE } from "@/lib/dashboard-nav";
import type { CampaignPlan } from "@/lib/api/campaign-plan";
import { PlanRow } from "./ui-bits";

/** How many versions the button makes. */
export const MORE_VERSIONS = 2;

/** The Studio page "Make 2 more versions" opens: its plan screen, with this plan's products and two previews. The price is Studio's own quote, shown there before anything is charged. */
export function moreVersionsHref(plan: Pick<CampaignPlan, "productIds">): string {
  const params = new URLSearchParams({ kind: "image", count: String(MORE_VERSIONS) });
  const products = plan.productIds.slice(0, 3);
  if (products.length > 0) params.set("products", products.join(","));
  return `/dashboard/studio/new?${params.toString()}`;
}

/**
 * "Make 2 more versions" (phase 4, G7): more ads for this plan, made in Studio. ★NOTHING IS PRICED OR CHARGED HERE. The button opens Studio's own plan screen with the products and two previews filled in, and
 * Studio shows its own price (the rate card's `creative.make_previews` per preview) and charges only when the merchant confirms there, only for what is delivered. Shown only with Studio.
 */
export function MoreVersionsRow({ plan }: { plan: Pick<CampaignPlan, "productIds"> }) {
  const { entitlements } = useAuth();
  if (!entitlements?.features?.includes(STUDIO_FEATURE)) return null;
  const href = moreVersionsHref(plan);
  return (
    <PlanRow
      title={`Make ${MORE_VERSIONS} more versions`}
      note="Studio makes two more looks for the ad. You see its price there, in Peaks, before anything is charged."
      action={<Button asChild size="sm" variant="outline"><Link href={href}>Make {MORE_VERSIONS} more versions</Link></Button>}
    />
  );
}
