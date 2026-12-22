"use client";

import { createContext, useContext, type ReactNode } from "react";
import { useWhenZoneState, type WhenZoneStatus } from "@/hooks/use-when-zone";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * THE BUSINESS ZONE, RESOLVED ONCE for the dashboard (the layout mounts this), so the many components that format dates through `useLocale` each read a context value instead of each opening the zone query
 * and the org read. `undefined` means no provider (a page outside the dashboard): the formatters then use the browser's zone. `null` zone means it is still being worked out, or could not be read.
 */
const BusinessZoneContext = createContext<{ zone: string | null; status: WhenZoneStatus } | undefined>(undefined);

export function BusinessZoneProvider({ children }: { children: ReactNode }) {
  const state = useWhenZoneState();
  return <BusinessZoneContext.Provider value={state}>{children}</BusinessZoneContext.Provider>;
}

/** The zone the provider resolved, or null when it is still unknown, could not be read, or there is no provider. */
export function useBusinessZoneValue(): string | null {
  return useContext(BusinessZoneContext)?.zone ?? null;
}

/** How far the zone got (`ready` with no provider: a page outside the dashboard has no zone to wait for). */
export function useBusinessZoneStatus(): WhenZoneStatus {
  return useContext(BusinessZoneContext)?.status ?? "ready";
}

/**
 * ★NO DATE IS DRAWN IN A GUESSED ZONE: the page content waits behind a skeleton until the zone is known or its read has failed, so a time never shows in the browser's zone and then flips to the business's.
 * The shell around it (navigation, header) is not held. A failed read opens the gate (there is nothing more to wait for); the pages that need the zone say so themselves.
 */
export function BusinessZoneGate({ children }: { children: ReactNode }) {
  const status = useBusinessZoneStatus();
  if (status !== "pending") return <>{children}</>;
  return (
    <div role="status" aria-busy="true" aria-label="Loading" data-slot="zone-gate" className="space-y-6 p-4 md:p-6">
      <Skeleton className="h-10 w-56" />
      <Skeleton className="h-24 w-full" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Skeleton className="h-32" />
        <Skeleton className="h-32" />
        <Skeleton className="h-32" />
      </div>
    </div>
  );
}
