import { Suspense } from "react";
import Link from "next/link";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { Button } from "@/components/ui/button";
import { NEEDS_OK_LABEL } from "@/lib/nav-copy";
import { LoadingState } from "@/components/console/page-states";
import { NeedsOkScreen } from "./_components/needs-ok-screen";

/**
 * /dashboard/content/needs-ok: "Needs your OK" (template T2): what Peakhour wrote by itself, or a teammate sent, waiting for a person.
 * Every post is decided in the detail beside the list. The route and label are exported from nav-copy.ts.
 */
export default function NeedsOkPage() {
  return (
    <PageShell width="wide">
      <PageHeader
        title={NEEDS_OK_LABEL}
        description="Posts Peakhour wrote by itself, waiting for you. Nothing here goes out until you approve it. Your own drafts and posts already scheduled never show here."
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
