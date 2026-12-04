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
    <PageShell width="narrow">
      <PageHeader title="Autonomy" description="How much each part of Peakhour may do without asking, and its limits." />
      <NotAvailableYet what="the one autonomy page. Limits are edited on three pages today" />
      <div>
        <Button asChild variant="outline" size="sm">
          <Link href="/dashboard/growth/rules">Open the current Growth limits</Link>
        </Button>
      </div>
      <div>
        <Button asChild variant="outline" size="sm">
          <Link href="/dashboard/commerce/autopilot">Open the current Commerce limits</Link>
        </Button>
      </div>
    </PageShell>
  );
}
