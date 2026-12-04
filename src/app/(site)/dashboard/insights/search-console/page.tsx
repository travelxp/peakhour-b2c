import { redirect } from "next/navigation";
import { withQuery } from "@/lib/redirect-with-query";

/** Moved to Website › Google search. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  redirect(withQuery("/dashboard/website/search", await searchParams));
}
