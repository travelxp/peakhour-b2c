import { redirect } from "next/navigation";
import { withQuery } from "@/lib/redirect-with-query";

/** Moved to Website › Traffic. The query string is kept: a Google Analytics connect lands here with `?integration=connected`. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  redirect(withQuery("/dashboard/website/traffic", await searchParams));
}
