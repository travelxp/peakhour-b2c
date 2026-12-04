import { redirect } from "next/navigation";

/** The old Results (web page clicks only). Content Results now holds it as "Web pages you published". */
export default function ContentLedgerRedirect(): never {
  redirect("/dashboard/content/results");
}
