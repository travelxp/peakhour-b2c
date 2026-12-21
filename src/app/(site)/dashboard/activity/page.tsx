import { Suspense } from "react";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { WindowPicker } from "@/components/console/window-picker";
import { LoadingState } from "@/components/console/page-states";
import { ActivityScreen } from "./_components/activity-screen";
import { DownloadCsv } from "./_components/download-csv";

export default function Page() {
  return (
    <PageShell width="wide">
      <PageHeader
        title="Activity"
        description="The work Peakhour did for this business, what it is doing now, and what it costs. Each item opens its result."
        actions={
          <Suspense fallback={null}>
            <div className="flex flex-wrap items-center gap-2">
              <WindowPicker compare={false} custom={false} />
              <DownloadCsv />
            </div>
          </Suspense>
        }
      />
      <Suspense fallback={<LoadingState shape="list" />}>
        <ActivityScreen />
      </Suspense>
    </PageShell>
  );
}
