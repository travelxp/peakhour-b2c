import { redirect } from "next/navigation";
import { redirectTarget } from "@/lib/commerce-redirect";

/** Renamed in the Console redesign: this address now opens /dashboard/commerce/products. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  redirect(redirectTarget("/dashboard/commerce/products", await searchParams));
}
