"use client";

import { createContext, useContext, type ReactNode } from "react";
import { useWhenZoneState, type WhenZoneState, type WhenZoneStatus } from "@/hooks/use-when-zone";

/**
 * THE BUSINESS ZONE, RESOLVED ONCE for the dashboard (the layout mounts this), so the many components that format dates through `useLocale` each read a context value instead of each opening the zone query
 * and the org read. `undefined` means no provider (a page outside the dashboard): the formatters then use the browser's zone. `null` zone means it is still being worked out, could not be read, or the business has none.
 * ★NOTHING WAITS ON IT BUT DATE AND TIME TEXT: children and their own queries mount at once (the page's speed never depends on the zone read); `useLocale` shows a short placeholder where a date goes until the zone is known.
 */
type ZoneContext = Pick<WhenZoneState, "zone" | "status" | "unset">;
const BusinessZoneContext = createContext<ZoneContext | undefined>(undefined);

export function BusinessZoneProvider({ children }: { children: ReactNode }) {
  const { zone, status, unset } = useWhenZoneState();
  return <BusinessZoneContext.Provider value={{ zone, status, unset }}>{children}</BusinessZoneContext.Provider>;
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
