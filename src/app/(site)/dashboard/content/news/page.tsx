import { redirect } from "next/navigation";
import { withQuery } from "@/lib/redirect-with-query";

/** News drafts waiting for a go are in Needs your OK; the news desk itself sits under Plan. The query is kept. */
export default async function NewsRedirect({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }): Promise<never> {
  redirect(withQuery("/dashboard/content/plan/news", await searchParams));
}
