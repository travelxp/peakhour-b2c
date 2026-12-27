import { Suspense } from "react";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { LoadingState } from "@/components/console/page-states";
import { LeadsActions } from "@/components/leads/leads-actions";
import { LeadsView } from "@/components/leads/leads-view";

/** Leads (T2 work queue): one queue for LinkedIn lead forms and buying comments, with the companies radar one click away. */
export default function Page() {
  return (
    <PageShell width="wide">
      <PageHeader
        title="Leads"
        description="People and companies who might buy, from buying questions in comments, your website forms and LinkedIn lead forms."
        actions={<LeadsActions />}
      />
      <Suspense fallback={<LoadingState shape="split" label="Loading leads" />}>
        <LeadsView />
      </Suspense>
    </PageShell>
  );
}
