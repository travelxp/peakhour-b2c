import { redirect } from "next/navigation";
import { oldAdsTarget } from "@/lib/growth-redirect";
import { CAMPAIGNS_ROUTE } from "@/lib/growth-v2-nav";

/** Ad campaigns live in Growth › Campaigns. `?new=1` opens New campaign; connect results are kept; the old per-channel switches are dropped. */
export default async function AdsRedirect({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  redirect(oldAdsTarget(CAMPAIGNS_ROUTE, await searchParams));
}
