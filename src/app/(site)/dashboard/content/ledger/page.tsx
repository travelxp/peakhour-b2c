import { redirect } from "next/navigation";
import { withQuery } from "@/lib/redirect-with-query";

/** The old Results (web page clicks only). Web page visits are in Website, Web pages now; Content Results holds the posts. The query is kept. */
export default async function ContentLedgerRedirect({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }): Promise<never> {
  redirect(withQuery("/dashboard/content/results", await searchParams));
}
