import { redirect } from "next/navigation";
import { withQuery } from "@/lib/redirect-with-query";

/** Moved to Website › Web pages. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  redirect(withQuery("/dashboard/website/pages", await searchParams));
}
