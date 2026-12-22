"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/providers/auth-provider";
import { STUDIO_FEATURE } from "@/lib/dashboard-nav";
import type { CampaignPlan } from "@/lib/api/campaign-plan";
import { usePlanCreatives } from "@/hooks/use-plan-creatives";
import { PlanRow } from "./ui-bits";

/** How many versions the button makes. */
export const MORE_VERSIONS = 2;

/** The Studio page "Make 2 more versions" opens: its plan screen, with this plan's products and two previews. The price is Studio's own quote, shown there before anything is charged. */
export function moreVersionsHref(plan: Pick<CampaignPlan, "productIds"> & { id?: string }): string {
  const params = new URLSearchParams({ kind: "image", count: String(MORE_VERSIONS) });
  // the plan travels with the link: Studio stores it on what it makes and offers the way back
  if (plan.id) params.set("plan", plan.id);
  const products = plan.productIds.slice(0, 3);
  if (products.length > 0) params.set("products", products.join(","));
  return `/dashboard/studio/new?${params.toString()}`;
}

/**
 * "Make 2 more versions" (phase 4, G7): more ads for this plan, made in Studio. ★NOTHING IS PRICED OR CHARGED HERE. The button opens Studio's own plan screen with the products and two previews filled in, and
 * Studio shows its own price (the rate card's `creative.make_previews` per preview) and charges only when the merchant confirms there, only for what is delivered. Shown only with Studio.
 */
export function MoreVersionsRow({ plan }: { plan: Pick<CampaignPlan, "productIds"> & { id?: string } }) {
  const { entitlements } = useAuth();
  if (!entitlements?.features?.includes(STUDIO_FEATURE)) return null;
  const href = moreVersionsHref(plan);
  return (
    <>
      <PlanRow
        title={`Make ${MORE_VERSIONS} more versions`}
        note="Studio makes two more looks for the ad. You see its price there, in Peaks, before anything is charged."
        action={<Button asChild size="sm" variant="outline"><Link href={href}>Make {MORE_VERSIONS} more versions</Link></Button>}
      />
      {plan.id ? <MadeForPlan planId={plan.id} /> : null}
    </>
  );
}

/** What Studio made for this plan (read free): one line each, opening it in Studio. Nothing is shown while there is none, or while it loads; a failed read says so. */
function MadeForPlan({ planId }: { planId: string }) {
  const q = usePlanCreatives(planId);
  if (q.isError) return <PlanRow note="What Studio made for this plan could not be read just now." action={<Button size="sm" variant="outline" onClick={() => void q.refetch()}>Try again</Button>} />;
  const items = q.data?.items ?? [];
  if (items.length === 0) return null;
  return (
    <PlanRow
      title="Made in Studio for this plan"
      note={
        <ul className="flex flex-col gap-1">
          {items.map((c) => (
            <li key={c.id}>
              <Link className="underline" href={`/dashboard/studio/new?c=${encodeURIComponent(c.id)}&plan=${encodeURIComponent(planId)}`}>{c.headline || "Untitled"}</Link>
              <span className="text-muted-foreground"> · {c.previewsReady} {c.previewsReady === 1 ? "preview" : "previews"} ready</span>
            </li>
          ))}
        </ul>
      }
    />
  );
}
