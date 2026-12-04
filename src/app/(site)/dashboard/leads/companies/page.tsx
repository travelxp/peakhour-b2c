import { Suspense } from "react";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { LoadingState } from "@/components/console/page-states";
import { WindowPicker } from "@/components/console/window-picker";
import { CompaniesView } from "@/components/leads/companies-view";

/** Leads › Companies paying attention (T2, read only): the company radar, moved here from the LinkedIn channel page. */
export default function Page() {
  return (
    <PageShell width="wide">
      <PageHeader
        title="Companies paying attention"
        description="Company Pages that liked, commented on or shared your LinkedIn posts. Read only. Peakhour never messages them for you."
        actions={<Suspense fallback={null}><WindowPicker /></Suspense>}
      />
      <Suspense fallback={<LoadingState shape="split" label="Loading companies" />}>
        <CompaniesView />
      </Suspense>
    </PageShell>
  );
}
