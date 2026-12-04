import { redirect } from "next/navigation";

/** Moved next to Audiences, which are built from it (Console redesign). */
export default function Page() {
  redirect("/dashboard/growth/campaigns/audiences/business");
}
