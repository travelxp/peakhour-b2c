import { Suspense } from "react";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { LoadingState } from "@/components/console/page-states";
import { RaiseButton } from "./_components/raise-button";
import { RaiseFromLink } from "./_components/raise-from-link";
import { SupportView } from "./_components/support-view";

export default function SupportPage() {
  return (
    <PageShell width="standard">
      <PageHeader title="Support" description="Report a problem, ask a question or suggest an improvement. We answer here and tell you by email." actions={<RaiseButton />} />
      <Suspense fallback={<LoadingState shape="split" label="Loading Support" />}>
        <SupportView />
        <RaiseFromLink />
      </Suspense>
    </PageShell>
  );
}
