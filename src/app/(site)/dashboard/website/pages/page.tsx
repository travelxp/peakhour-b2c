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
      <PageHeader title="Web pages" description="Pages Peakhour writes and publishes for your business." />
      <NotAvailableYet what="the rebuilt web pages queue" />
      <div>
        <Button asChild variant="outline" size="sm">
          <Link href="/dashboard/pages">Open the current version</Link>
        </Button>
      </div>
    </PageShell>
  );
}
