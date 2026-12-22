import { redirect } from "next/navigation";
import { withQuery } from "@/lib/redirect-with-query";

/** Sources are "Citations" under Plan. A `?source=` deep link and any other query are kept. */
export default async function SourcesRedirect({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }): Promise<never> {
  redirect(withQuery("/dashboard/content/plan/sources", await searchParams));
}
