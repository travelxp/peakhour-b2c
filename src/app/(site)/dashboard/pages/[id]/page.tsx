import { redirect } from "next/navigation";
import { withQuery } from "@/lib/redirect-with-query";

/** A page draft's review is the selected row of Website › Web pages (`?item=`). Old links to one page keep working. */
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  redirect(withQuery("/dashboard/website/pages", await searchParams, { item: id }));
}
