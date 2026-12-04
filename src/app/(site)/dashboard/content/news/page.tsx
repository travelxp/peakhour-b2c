import { redirect } from "next/navigation";

/** News drafts waiting for a go are in Needs your OK; the news desk itself sits under Plan. */
export default function NewsRedirect(): never {
  redirect("/dashboard/content/plan/news");
}
