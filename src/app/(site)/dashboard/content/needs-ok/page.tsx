import { Suspense } from "react";
import Link from "next/link";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { Button } from "@/components/ui/button";
import { NEEDS_OK_LABEL, SUB_COPY, NEEDS_OK_HREF } from "@/lib/nav-copy";
import { LoadingState } from "@/components/console/page-states";
import { NeedsOkScreen } from "./_components/needs-ok-screen";

/**
 * /dashboard/content/needs-ok: "Needs your OK" (template T2), the one list of content waiting for a person. Drafts, reuse sets and news
 * drafts are decided in the detail beside the list; the rest open the screen that approves them. The route and label are exported from nav-copy.ts.
 */
export default function NeedsOkPage() {
  return (
    <PageShell width="wide">
      <PageHeader
        title={NEEDS_OK_LABEL}
        description={SUB_COPY[NEEDS_OK_HREF].description}
        actions={
          <Button asChild variant="outline">
            <Link href="/dashboard/settings/autonomy">Automatic writing settings</Link>
          </Button>
        }
      />
      <Suspense fallback={<LoadingState shape="split" />}>
        <NeedsOkScreen />
      </Suspense>
    </PageShell>
  );
}
