import { Suspense } from "react";
import { LoadingState } from "@/components/console/page-states";
import { SimpleMakeRoute } from "@/components/studio/easy/routes";
import { EASY_COPY } from "@/lib/studio-easy-copy";

/**
 * Studio › Make (owner approved 2026-12-29, prototype `#studio-easy`): the simple page is the default. The four-step page is unchanged at `studio/advanced`;
 * `studio/new`, `batches/[id]` and `c/[id]` stay as the drill-ins.
 */
export default function StudioPage() {
  return (
    <Suspense fallback={<LoadingState shape="split" label={EASY_COPY.loading} />}>
      <SimpleMakeRoute />
    </Suspense>
  );
}
