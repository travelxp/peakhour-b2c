import { Suspense } from "react";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { LoadingState } from "@/components/console/page-states";
import { ShortlistHeaderActions, ShortlistPage } from "@/components/studio/shortlist-page";

/** Studio › Shortlist (T2): previews you hearted, grouped by the post they are for. "Make final · N Peaks" is on the page, not only in a bar. */
export default function StudioShortlistPage() {
  return (
    <PageShell>
      <PageHeader
        title="Shortlist"
        description="Previews you hearted, grouped by the post they are for. Make the final here and it is saved in Drive and attached to the post."
        actions={<ShortlistHeaderActions />}
      />
      <Suspense fallback={<LoadingState shape="split" label="Loading your shortlist" />}>
        <ShortlistPage />
      </Suspense>
    </PageShell>
  );
}
