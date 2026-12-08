import { redirect } from "next/navigation";
import { withQuery } from "@/lib/redirect-with-query";

/** The idea board is Content > Plan now (ideas by stage: Plan > Idea pipeline). The query is kept. */
export default async function StrategistRedirect({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }): Promise<never> {
  redirect(withQuery("/dashboard/content/plan", await searchParams));
}
