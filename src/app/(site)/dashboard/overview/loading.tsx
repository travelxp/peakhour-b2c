"use client";

import { PageShell, PageHeader } from "@/components/dashboard/page-shell";
import { LoadingState } from "@/components/console/page-states";

/**
 * Home is the heaviest route chunk in the dashboard, so on a client navigation this fallback is what the merchant sees while it downloads.
 * It has the page's own title and the template's shape (list, tiles, list), so nothing jumps when the real page arrives.
 */
export default function OverviewLoading() {
  return (
    <PageShell width="wide">
      <PageHeader title="Home" />
      <LoadingState shape="list" label="Loading what is waiting for you" />
      <LoadingState shape="tiles" label="Loading your figures" />
      <LoadingState shape="list" label="Loading what Peakhour did" />
    </PageShell>
  );
}
