"use client";

import { GOOGLE_CHECKED_PROVIDERS } from "@/lib/integrations-row";
import { Button } from "@/components/ui/button";
import { useMeasurementHealthQuery } from "@/components/growth/use-measurement-health-query";

/** The Google accounts the notice speaks for. */
export const GOOGLE_STATUS_PROVIDERS: ReadonlySet<string> = GOOGLE_CHECKED_PROVIDERS;

/** The drawn sentence (Connected accounts, "Website and Google"), word for word. */
export const GOOGLE_STATUS_UNREADABLE =
  "Couldn't load the status of your Google accounts. They may be fine; Peakhour just can't check right now. Analytics, Search Console and Business Profile keep their last known state.";

/**
 * Said under "Website and Google" when the live Google read (the measurement-health check) fails.
 *
 * ★A FAILED READ IS NOT "ALL FINE" AND NOT "DISCONNECTED" (owner rule, prototype 2026-12-22: "Errors never look empty"). The health panel
 * above says nothing on a failed read, on purpose (a qualifier that cannot load is not a finding), so without this the Google rows read as
 * healthy with no hint that Peakhour could not check. Renders nothing while loading and after a successful read.
 */
export function GoogleStatusNotice() {
  const health = useMeasurementHealthQuery();
  if (!health.isError) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs text-muted-foreground" role="alert" data-testid="google-status-unreadable">
      <span>{GOOGLE_STATUS_UNREADABLE}</span>
      <Button variant="outline" size="sm" className="h-7 px-2 text-xs" disabled={health.isFetching} onClick={() => void health.refetch()}>
        Try again
      </Button>
    </div>
  );
}
