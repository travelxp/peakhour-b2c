import { redirect } from "next/navigation";
import { withQuery } from "@/lib/growth-redirect";
import { CAMPAIGNS_ROUTE } from "@/lib/growth-v2-nav";

/** Ad campaigns moved into Growth › Campaigns. Every query (`?channel=`, `?adAccount=`, connect results) is kept. */
export default async function AdsRedirect({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  redirect(withQuery(CAMPAIGNS_ROUTE, await searchParams));
}
