import { redirect } from "next/navigation";

/** Folded into Content > Comments (one queue across channels), filtered to this channel. */
export default function InstagramCommentsPage() {
  redirect("/dashboard/content/comments?channel=instagram");
}
