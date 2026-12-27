import { Suspense } from "react";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { LoadingState } from "@/components/console/page-states";
import { BatchStartEntry, LatestBatchLink } from "@/components/studio/batch-start";
import { STUDIO_COPY } from "@/lib/studio-copy";
import { MakeHeaderActions, MakePage } from "@/components/studio/make-page";

/**
 * Studio › Make: the four steps on one page (choose what to make, describe it and make previews, heart, make the final), then what is already made,
 * saved plans and Running now. `studio/new`, `batches/[id]` and `c/[id]` stay as the drill-ins.
 */
export default function StudioPage() {
  return (
    <PageShell>
      <PageHeader
        title="Make"
        description={STUDIO_COPY.make.description}
        actions={
          <>
            <MakeHeaderActions />
            <LatestBatchLink />
            <BatchStartEntry />
          </>
        }
      />
      <Suspense fallback={<LoadingState shape="split" label="Loading Make" />}>
        <MakePage />
      </Suspense>
    </PageShell>
  );
}
