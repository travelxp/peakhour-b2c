import { redirect } from "next/navigation";
import { staffRedirect } from "@/lib/support/redirects";

/** The staff queue needs a CMS sign-in, so it lives at /cms/support. */
export default function Page() {
  redirect(staffRedirect());
}
