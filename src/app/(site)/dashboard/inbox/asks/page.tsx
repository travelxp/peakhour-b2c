import { Suspense } from "react";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { LoadingState } from "@/components/console/page-states";
import { WindowPicker } from "@/components/console/window-picker";
import { AsksView } from "@/components/inbox/asks-view";

/** Inbox › What customers ask about: the topic queue (replaces the Insights tab). The old "Ask your inbox" box is retired: the Console's Ask replaces it. */
export default function Page() {
  return (
    <PageShell width="wide">
      <PageHeader
        title="What customers ask about"
        description="The questions customers asked most in their messages. Answer them once so the Shopper assistant can handle them next time."
        actions={<Suspense fallback={null}><WindowPicker /></Suspense>}
      />
      <Suspense fallback={<LoadingState shape="split" label="Loading what customers ask about" />}>
        <AsksView />
      </Suspense>
    </PageShell>
  );
}
