import { redirect } from "next/navigation";

/** Holidays and events are managed from Plan. */
export default function SeasonalEventsRedirect(): never {
  redirect("/dashboard/content/plan/holidays");
}
