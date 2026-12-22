import { redirect } from "next/navigation";

/** Folded into Content > Comments (one queue across channels), filtered to this channel. */
export default function FacebookCommentsPage() {
  redirect("/dashboard/content/comments?channel=facebook");
}
