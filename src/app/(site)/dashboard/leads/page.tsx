import { Suspense } from "react";
import Link from "next/link";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { LoadingState } from "@/components/console/page-states";
import { Button } from "@/components/ui/button";
import { LeadsView } from "@/components/leads/leads-view";

/** Leads (T2 work queue): one queue for LinkedIn lead forms and buying comments, with the companies radar one click away. */
export default function Page() {
  return (
    <PageShell width="wide">
      <PageHeader
        title="Leads"
        description="People and companies who might buy, from buying questions in comments and your LinkedIn lead forms."
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href="/dashboard/leads/companies">Companies paying attention</Link>
          </Button>
        }
      />
      <Suspense fallback={<LoadingState shape="split" label="Loading leads" />}>
        <LeadsView />
      </Suspense>
    </PageShell>
  );
}
