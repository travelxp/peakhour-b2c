import { Suspense } from "react";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { WindowPicker } from "@/components/console/window-picker";
import { Memory } from "@/components/studio/memory";
import { TREND_MAX_WINDOW_DAYS } from "@/lib/studio-memory";

/**
 * Studio › What we've learned (T3 tiles with T5 sections): is it getting better (the picked window against the one before it), your taste (stop using any
 * line), the Brand Kit rules that always win, and the privacy switch with Forget (asks first).
 */
export default function StudioLearnedPage() {
  return (
    // The picker and the memory read the window from the address, so both sit inside a Suspense boundary.
    <Suspense>
      <PageShell>
        <PageHeader
          title="What we've learned"
          description="What Studio has picked up from your hearts and edits, and whether it is helping. You can stop any of it."
          actions={<WindowPicker compare={false} maxDays={TREND_MAX_WINDOW_DAYS} />}
        />
        <Memory />
      </PageShell>
    </Suspense>
  );
}
