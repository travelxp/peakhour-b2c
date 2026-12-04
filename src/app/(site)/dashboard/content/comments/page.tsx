import Link from "next/link";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { NotAvailableYet } from "@/components/console";
import { Button } from "@/components/ui/button";

/**
 * Placeholder for a route of the Console redesign (docs/ux/console-redesign/MAP.md). It exists so the navigation never 404s.
 * The page lane that owns this directory replaces this file.
 */
export default function Page() {
  return (
    <PageShell width="standard">
      <PageHeader title="Comments" description="Public comments on your posts, across every channel." />
      <NotAvailableYet what="the one comments queue across channels" />
      <div>
        <Button asChild variant="outline" size="sm">
          <Link href="/dashboard/content/facebook/comments">Open Facebook comments</Link>
        </Button>
      </div>
      <div>
        <Button asChild variant="outline" size="sm">
          <Link href="/dashboard/content/instagram/comments">Open Instagram comments</Link>
        </Button>
      </div>
    </PageShell>
  );
}
