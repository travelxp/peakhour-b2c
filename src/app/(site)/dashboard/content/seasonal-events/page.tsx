import { redirect } from "next/navigation";
import { withQuery } from "@/lib/redirect-with-query";

/** Holidays and events are managed from Plan. The query is kept. */
export default async function SeasonalEventsRedirect({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }): Promise<never> {
  redirect(withQuery("/dashboard/content/plan/holidays", await searchParams));
}
