import { redirect } from "next/navigation";

/** The old Media page is Drive now. */
export default function MediaPage() {
  redirect("/dashboard/drive");
}
