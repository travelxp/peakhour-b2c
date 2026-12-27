import { Suspense } from "react";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { LoadingState } from "@/components/console/page-states";
import { WindowPicker } from "@/components/console/window-picker";
import { ResultsView } from "@/components/inbox/results-view";

/** Inbox › Support results (T3): one window for the whole page, four tiles, messages by hour, a table by channel and what changed. */
export default function Page() {
  return (
    <PageShell width="wide">
      <PageHeader
        title="Support results"
        description="How fast customers got answers, and how many the assistant handled. Every number follows the window."
        actions={<Suspense fallback={null}><WindowPicker /></Suspense>}
      />
      <Suspense fallback={<LoadingState shape="tiles" label="Loading support results" />}>
        <ResultsView />
      </Suspense>
    </PageShell>
  );
}
