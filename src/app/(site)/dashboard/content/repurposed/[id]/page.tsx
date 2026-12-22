"use client";

import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import { ItemGone } from "@/components/console/item-gone";
import { repurposedGone, useRepurposedBatch } from "@/hooks/use-repurposed-batch";
import { CONTENT_NEEDS_OK } from "@/lib/content-nav";
import { repurposedDestination } from "@/lib/needs-ok-link";

/**
 * An old link to one reuse set. It goes where the set is dealt with NOW: Needs your OK while it waits for an OK, the Calendar once approved, Results once published,
 * Create while it is a draft. A set that was skipped, discarded or expired, or that the api says is not there (or not yours), says so instead of opening anything.
 */
export default function RepurposedBatchPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const q = useRepurposedBatch(id);
  const dest = q.data ? repurposedDestination(q.data.status, id, q.data.create != null) : null;
  const href = dest && "href" in dest ? dest.href : null;
  useEffect(() => {
    if (href) router.replace(href);
  }, [href, router]);
  const back = { href: CONTENT_NEEDS_OK, label: "Open Needs your OK" };
  return (
    <PageShell>
      <PageHeader title="Opening this post" />
      {dest && "gone" in dest ? (
        <ItemGone title={dest.gone.title} text={dest.gone.text} back={back} />
      ) : q.isError && repurposedGone(q.error) ? (
        <ItemGone title="This post is gone or not yours" text="It may have been removed, or it belongs to another business." back={back} />
      ) : q.isError ? (
        <ErrorState what="this post" onRetry={() => void q.refetch()} />
      ) : (
        <LoadingState shape="split" label="Opening this post" />
      )}
    </PageShell>
  );
}
