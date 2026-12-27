import { redirect } from "next/navigation";
import { withQuery } from "@/lib/growth-redirect";
import { CAMPAIGNS_ROUTE } from "@/lib/growth-v2-nav";

/** Ad channels folded into Growth › Campaigns (one table, one currency, one window). */
export default async function GrowthChannelsRedirect({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  redirect(withQuery(CAMPAIGNS_ROUTE, await searchParams));
}
