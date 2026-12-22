"use client";

import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import { useRepurposedBatch } from "@/hooks/use-repurposed-batch";
import { repurposedDestination } from "@/lib/needs-ok-link";

/**
 * An old link to one reuse set. It goes where the set is dealt with NOW: Needs your OK while it waits for an OK, the Calendar once approved, Results once published.
 * (A fixed redirect to Needs your OK would land a scheduled or posted set on a row that is no longer there.)
 */
export default function RepurposedBatchPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const q = useRepurposedBatch(id);
  const status = q.data?.status;
  useEffect(() => {
    if (status !== undefined) router.replace(repurposedDestination(status, id));
  }, [status, id, router]);
  return (
    <PageShell>
      <PageHeader title="Opening this post" />
      {q.isError ? <ErrorState what="this post" onRetry={() => void q.refetch()} /> : <LoadingState shape="split" label="Opening this post" />}
    </PageShell>
  );
}
