import { Suspense } from "react";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { WindowPicker } from "@/components/console/window-picker";
import { LoadingState } from "@/components/console/page-states";
import { ActivityScreen } from "./_components/activity-screen";

export default function Page() {
  return (
    <PageShell width="wide">
      <PageHeader
        title="Activity"
        description="Everything Peakhour did for this business, what it is doing right now, and what did not finish."
        actions={<Suspense fallback={null}><WindowPicker /></Suspense>}
      />
      <Suspense fallback={<LoadingState shape="list" />}>
        <ActivityScreen />
      </Suspense>
    </PageShell>
  );
}
