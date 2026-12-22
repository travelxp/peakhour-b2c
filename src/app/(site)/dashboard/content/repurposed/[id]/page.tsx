import { redirect } from "next/navigation";
import { needsOkLink } from "@/lib/needs-ok-link";

/** A reuse set is now reviewed in the detail of Needs your OK (Approve or Not now, behind a confirm). Old links land on that row. */
export default async function RepurposedBatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(needsOkLink("batch", id));
}
