"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/providers/auth-provider";
import { STUDIO_FEATURE } from "@/lib/dashboard-nav";
import { STUDIO_PATHS } from "@/lib/studio-flow";
import { validPlanId } from "@/lib/plan-link";
import type { CampaignPlan } from "@/lib/api/campaign-plan";
import { usePlanCreatives, type PlanCreative } from "@/hooks/use-plan-creatives";
import { PlanRow } from "./ui-bits";

/** How many versions the button makes. */
export const MORE_VERSIONS = 2;

/** The Studio page "Make 2 more versions" opens: its plan screen, with this plan's products and two previews. The price is Studio's own quote, shown there before anything is charged. */
export function moreVersionsHref(plan: Pick<CampaignPlan, "productIds"> & { id?: string }): string {
  const params = new URLSearchParams({ kind: "image", count: String(MORE_VERSIONS) });
  // the plan travels with the link: Studio stores it on what it makes and offers the way back
  const planId = validPlanId(plan.id);
  if (planId) params.set("plan", planId);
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
  const planId = validPlanId(plan.id);
  return (
    <>
      <PlanRow
        title={`Make ${MORE_VERSIONS} more versions`}
        note="Studio makes two more looks for the ad. You see its price there, in Peaks, before anything is charged."
        action={<Button asChild size="sm" variant="outline"><Link href={href}>Make {MORE_VERSIONS} more versions</Link></Button>}
      />
      {planId ? <MadeForPlan planId={planId} /> : null}
    </>
  );
}

/** Where a made-for-plan creative opens: a brief that was never pressed, or whose previews failed, goes back to the plan screen (to continue); anything further along has its own page. */
const openHref = (c: PlanCreative, planId: string): string =>
  c.status === "brief" || c.status === "previews_failed"
    ? `/dashboard/studio/new?c=${encodeURIComponent(c.id)}&plan=${encodeURIComponent(planId)}`
    : STUDIO_PATHS.creative(c.id);

/** The line beside a creative follows its status: what was made, not a count of zero. */
export function madeLine(c: Pick<PlanCreative, "status" | "previewsReady">): string {
  if (c.status === "brief") return "Nothing made yet";
  if (c.status === "making_previews") return "Making...";
  if (c.status === "previews_failed") return "Previews failed";
  // ★A FINISHED PICTURE SAYS SO BEFORE ANY COUNT: the api counts its previews too (has_final carries them), and "3 previews ready" would read as work still waiting.
  if (c.status === "has_final") return "Finished";
  // previews_ready with none counted yet is still being made, never "0 previews ready"
  return c.previewsReady > 0 ? `${c.previewsReady} ${c.previewsReady === 1 ? "preview" : "previews"} ready` : "Making...";
}

/** What Studio made for this plan (read free): one line each, opening it in Studio. Nothing is shown while there is none, or while it loads; a failed read says so. The api sends the newest 20 and the total, so "and N more" is true. */
function MadeForPlan({ planId }: { planId: string }) {
  const q = usePlanCreatives(planId);
  if (q.isError) return <PlanRow note="What Studio made for this plan could not be read just now." action={<Button size="sm" variant="outline" onClick={() => void q.refetch()}>Try again</Button>} />;
  const items = q.data?.items ?? [];
  if (items.length === 0) return null;
  const more = Math.max(0, (q.data?.total ?? items.length) - items.length);
  return (
    <PlanRow
      title="Made in Studio for this plan"
      note={
        <ul className="flex flex-col gap-1">
          {items.map((c) => (
            <li key={c.id}>
              <Link className="underline" href={openHref(c, planId)}>{c.headline || "Untitled"}</Link>
              <span className="text-muted-foreground"> · {madeLine(c)}</span>
            </li>
          ))}
          {more > 0 ? <li className="text-muted-foreground">and {more} more</li> : null}
        </ul>
      }
    />
  );
}
