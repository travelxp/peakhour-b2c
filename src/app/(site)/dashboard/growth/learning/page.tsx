import { redirect } from "next/navigation";
import { withQuery } from "@/lib/growth-redirect";
import { WORKING_ROUTE } from "@/lib/growth-v2-nav";

/** Learning is now Growth › What's working. */
export default async function GrowthLearningRedirect({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  redirect(withQuery(WORKING_ROUTE, await searchParams));
}
