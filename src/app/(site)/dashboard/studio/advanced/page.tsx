import { Suspense } from "react";
import { LoadingState } from "@/components/console/page-states";
import { AdvancedMakeRoute } from "@/components/studio/easy/routes";

/** The four-step Make page: choose what to make, describe it and make previews, heart, make the final; then what is already made, saved plans and Running now. */
export default function StudioAdvancedPage() {
  return (
    <Suspense fallback={<LoadingState shape="split" label="Loading Make" />}>
      <AdvancedMakeRoute />
    </Suspense>
  );
}
