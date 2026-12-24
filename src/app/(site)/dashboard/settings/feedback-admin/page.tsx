import { redirect } from "next/navigation";
import { oldTicketsRedirect } from "@/lib/support/redirects";

/** An old address, kept so a saved link opens the business's own tickets. */
export default function Page() {
  redirect(oldTicketsRedirect());
}
