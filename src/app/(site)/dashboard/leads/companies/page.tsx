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
      <PageHeader title="Companies paying attention" description="Companies that keep looking at your posts, to follow up." />
      <NotAvailableYet what="the companies list, which is rebuilt from LinkedIn engagement" />
      <div>
        <Button asChild variant="outline" size="sm">
          <Link href="/dashboard/content/linkedin">Open the current version</Link>
        </Button>
      </div>
    </PageShell>
  );
}
