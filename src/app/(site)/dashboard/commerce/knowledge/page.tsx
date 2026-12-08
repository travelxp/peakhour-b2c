import { redirect } from "next/navigation";
import { redirectTarget } from "@/lib/commerce-redirect";

/** Renamed in the Console redesign: this address now opens /dashboard/commerce/assistant?tab=answers. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  redirect(redirectTarget("/dashboard/commerce/assistant?tab=answers", await searchParams));
}
