import { redirect } from "next/navigation";
import { redirectTarget } from "@/lib/commerce-redirect";

/** Channels became "Where it's on", a card on Shopper assistant (CM-ASSIST): this address now opens it. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  redirect(redirectTarget("/dashboard/commerce/assistant", await searchParams));
}
