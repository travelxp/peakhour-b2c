"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import type { useBusinessZoneState } from "@/hooks/use-business-zone";

/**
 * Says why a form that writes a time cannot go yet (TZONE review): the business's zone is still being read, could not be read (with a retry), or the business has none.
 * ★Nothing here falls back to UTC, because a time written under a guessed zone is a post that goes out at the wrong hour. Renders nothing once the zone is known.
 */
export function ZoneGateNote({ zone }: { zone: ReturnType<typeof useBusinessZoneState> }) {
  if (zone.ready) return null;
  if (zone.failed) {
    return (
      <div role="alert" className="flex items-center justify-between gap-3 rounded-md border border-warning bg-warning/10 px-3 py-2 text-sm" data-testid="zone-gate-failed">
        <span>Your business time zone could not be read, so nothing can be scheduled yet.</span>
        <Button type="button" size="sm" variant="outline" onClick={zone.retry}>Retry</Button>
      </div>
    );
  }
  if (zone.unset) {
    return (
      <p role="status" className="text-sm text-muted-foreground" data-testid="zone-gate-unset">
        Choose your business time zone in <Link href="/dashboard/settings" className="underline underline-offset-2">Settings</Link> before scheduling.
      </p>
    );
  }
  return <p role="status" className="text-sm text-muted-foreground" data-testid="zone-gate-loading">Reading your business time zone…</p>;
}
