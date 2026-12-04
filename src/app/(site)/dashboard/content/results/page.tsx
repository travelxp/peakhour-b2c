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
      <PageHeader title="Results" description="What your published content earned: visits, leads and sales." />
      <NotAvailableYet what="sales, leads and visits per post. Only web page clicks are counted today" />
      <div>
        <Button asChild variant="outline" size="sm">
          <Link href="/dashboard/content/ledger">Open the current version</Link>
        </Button>
      </div>
    </PageShell>
  );
}
