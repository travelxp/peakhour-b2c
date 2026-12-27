"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import Link from "next/link";
import { useWhenZoneState, type WhenZoneState, type WhenZoneStatus } from "@/hooks/use-when-zone";
import { useAuth } from "@/providers/auth-provider";
import { forgetTeamTimeZone, holdTeamZoneFor, setTeamTimeZone } from "@/lib/team-time-zone";

/**
 * THE BUSINESS ZONE, RESOLVED ONCE for the dashboard (the layout mounts this), so the many components that format dates through `useLocale` each read a context value instead of each opening the zone query
 * and the org read. `undefined` means no provider (the CMS, a page outside the dashboard): `useLocale` then formats in the STAFF zone (IST), never the browser's. `null` zone means it is still being worked out, could not be read, or the business has none.
 * ★NOTHING WAITS ON IT BUT DATE AND TIME TEXT: children and their own queries mount at once (the page's speed never depends on the zone read); `useLocale` shows a short placeholder where a date goes until the zone is known.
 */
type ZoneContext = Pick<WhenZoneState, "zone" | "status" | "unset" | "retry">;
const BusinessZoneContext = createContext<ZoneContext | undefined>(undefined);

export function BusinessZoneProvider({ children }: { children: ReactNode }) {
  const { zone, status, unset, retry } = useWhenZoneState();
  const { business } = useAuth();
  // ★HELD FOR THE PLAIN FORMATTERS (`lib/zoned-format`, the Inbox's): set DURING RENDER from the ANSWER only (a different business drops the held zone first; unset or unreadable forgets it), so no function formats a merchant time in a zone nobody chose
  holdTeamZoneFor(business?._id ?? "none");
  if (zone) setTeamTimeZone(zone);
  else if (status !== "pending") forgetTeamTimeZone();
  // ★ONE OBJECT PER ANSWER: a new object on every render would re-render every `useLocale` consumer in the dashboard each time the layout does
  const value = useMemo(() => ({ zone, status, unset, retry }), [zone, status, unset, retry]);
  return <BusinessZoneContext.Provider value={value}>{children}</BusinessZoneContext.Provider>;
}

/** The zone the provider resolved, or null when it is still unknown, could not be read, the business has none, or there is no provider. */
export function useBusinessZoneValue(): string | null {
  return useContext(BusinessZoneContext)?.zone ?? null;
}

/** How far the zone got (`ready` with no provider: a page outside the dashboard has no zone to wait for). */
export function useBusinessZoneStatus(): WhenZoneStatus {
  return useContext(BusinessZoneContext)?.status ?? "ready";
}

/** The whole answer (undefined with no provider). */
export function useBusinessZoneState(): ZoneContext | undefined {
  return useContext(BusinessZoneContext);
}

/**
 * ★ONE BANNER, FOR THE WHOLE DASHBOARD, when the business time zone could not be read: dates and times show a dash meanwhile (never the browser's zone), and this says why and offers a retry. Nothing is drawn
 * while the zone is pending or known, and nothing outside the dashboard (no provider).
 */
export function BusinessZoneBanner() {
  const state = useBusinessZoneState();
  // ★A BUSINESS THAT HOLDS NO ZONE (none chosen, no store zone, and its country has no one zone): dates show a placeholder, never UTC and never the browser's zone, and this says how to fix it
  if (state?.status === "ready" && state.unset) return <PickZonePrompt />;
  if (state?.status !== "error") return null;
  return (
    <div role="alert" data-slot="zone-banner" className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm">
      <span>We could not read your business time zone, so dates and times are not shown for now.</span>
      <button type="button" className="font-medium underline underline-offset-2" onClick={state.retry}>
        Try again
      </button>
    </div>
  );
}

/** What stops a time being drawn: the business holds no zone ("unset") or the read failed ("error"); null while it is loading or known. */
export function useZoneProblem(): "unset" | "error" | null {
  const state = useBusinessZoneState();
  if (state?.status === "error") return "error";
  if (state?.status === "ready" && state.unset) return "unset";
  return null;
}

/** The pick-a-zone prompt or the Retry for `useZoneProblem()`, and nothing for no problem. A screen that cannot draw its times shows this in place of them (never a skeleton for ever, never UTC). */
export function ZoneProblem() {
  const state = useBusinessZoneState();
  const problem = useZoneProblem();
  if (problem === "unset") return <PickZonePrompt />;
  if (problem !== "error") return null;
  return (
    <div role="alert" data-slot="zone-error" className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm">
      <span>We could not read your business time zone, so dates and times are not shown.</span>
      <button type="button" className="font-medium underline underline-offset-2" onClick={state?.retry}>
        Try again
      </button>
    </div>
  );
}

/** The link that fixes an unset zone: the business's own time zone is picked in Settings > General. */
export function PickZonePrompt() {
  return (
    <div role="status" data-slot="zone-unset" className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm">
      <span>Dates and times are not shown until your business time zone is set.</span>
      <Link href="/dashboard/settings" className="font-medium underline underline-offset-2">
        Pick your business time zone
      </Link>
    </div>
  );
}
