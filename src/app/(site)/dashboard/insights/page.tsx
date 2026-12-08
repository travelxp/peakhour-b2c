import { redirect } from "next/navigation";
import { withQuery } from "@/lib/redirect-with-query";

/** `/dashboard/insights` never had a page (it 404ed). Insights is now Website › Traffic. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  redirect(withQuery("/dashboard/website/traffic", await searchParams));
}
