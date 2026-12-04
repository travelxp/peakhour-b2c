import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { CONTENT_PLAN } from "@/lib/content-nav";

/** The back link on the pages that sit under Plan (holidays, news drafts, citations, pipeline): sub-pages are reached from Plan, not from a second tab strip. */
export function PlanBack() {
  return (
    <Link href={CONTENT_PLAN} className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
      <ArrowLeft className="size-4" aria-hidden /> Plan
    </Link>
  );
}
