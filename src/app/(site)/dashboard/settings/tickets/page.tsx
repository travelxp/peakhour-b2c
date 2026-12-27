import { redirect } from "next/navigation";
import { ticketsRedirect } from "@/lib/support/redirects";

/** Support tickets moved to Support in the sidebar. `?item=` (a ticket) travels as `?ticket=`. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  redirect(ticketsRedirect(await searchParams));
}
