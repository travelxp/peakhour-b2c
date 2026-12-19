import { redirect } from "next/navigation";
import { staffRedirect } from "@/lib/support/redirects";

/** Feedback Tickets became the Support queue. */
export default function Page() {
  redirect(staffRedirect());
}
