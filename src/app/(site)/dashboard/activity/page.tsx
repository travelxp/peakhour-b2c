import { Suspense } from "react";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { LoadingState } from "@/components/console/page-states";
import { ActivityScreen } from "./_components/activity-screen";

export default function Page() {
  return (
    <PageShell width="standard">
      <PageHeader title="Activity" description="Work Peakhour is doing for you right now, what it did, and what did not finish." />
      <Suspense fallback={<LoadingState shape="list" />}>
        <ActivityScreen />
      </Suspense>
    </PageShell>
  );
}
