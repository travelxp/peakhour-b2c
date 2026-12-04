import { redirect } from "next/navigation";

/** The idea board is Content > Plan now (ideas by stage: Plan > Idea pipeline). */
export default function StrategistRedirect(): never {
  redirect("/dashboard/content/plan");
}
