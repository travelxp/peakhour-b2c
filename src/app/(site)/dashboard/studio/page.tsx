import { Suspense } from "react";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { LoadingState } from "@/components/console/page-states";
import { BatchStartEntry } from "@/components/studio/batch-start";
import { MakeHeaderActions, MakePage } from "@/components/studio/make-page";

/**
 * Studio › Make (T2). Running now, the ideas list beside the brief (product, format, how many previews, "Make N previews · up to N Peaks"), and
 * what is already made. `studio/new`, `batches/[id]` and `c/[id]` stay as the drill-ins.
 */
export default function StudioPage() {
  return (
    <PageShell>
      <PageHeader
        title="Make"
        description="Pick an idea or a product, choose a format and how many previews. Heart the ones you like and they go to your Shortlist."
        actions={
          <>
            <MakeHeaderActions />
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
