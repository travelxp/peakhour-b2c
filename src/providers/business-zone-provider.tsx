"use client";

import { createContext, useContext, type ReactNode } from "react";
import { useWhenZone } from "@/hooks/use-when-zone";

/**
 * THE BUSINESS ZONE, RESOLVED ONCE for the dashboard (the layout mounts this), so the many components that format dates through `useLocale` each read a context value instead of each opening the zone query
 * and the org read. `undefined` means no provider (a page outside the dashboard): the formatters then use the browser's zone. `null` means the provider is still working the zone out.
 */
const BusinessZoneContext = createContext<string | null | undefined>(undefined);

export function BusinessZoneProvider({ children }: { children: ReactNode }) {
  const zone = useWhenZone();
  return <BusinessZoneContext.Provider value={zone}>{children}</BusinessZoneContext.Provider>;
}

/** The zone the provider resolved, or null when it is still unknown or there is no provider. */
export function useBusinessZoneValue(): string | null {
  return useContext(BusinessZoneContext) ?? null;
}
