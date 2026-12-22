"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { deskKeys } from "@/hooks/use-desk-settings";
import { teamTimeZone, teamZoneFrom } from "@/lib/team-time-zone";
import type { TeamZoneResponse } from "@/lib/inbox-desk";

/**
 * The business's own time zone, read from the same answer (and the same cache entry) `useTeamClock` reads, without that hook's Inbox weight: for a page that only
 * needs to date a line in the business's zone (Drive's "Made …"). Until the answer arrives, or if it fails, the held zone (UTC when none is known, which the screens name) is used.
 */
export function useBusinessZone(): string {
  const { business } = useAuth();
  const biz = business?._id ?? "none";
  const q = useQuery({
    queryKey: deskKeys.zone(biz),
    queryFn: () => api.get<TeamZoneResponse>("/v1/inbox-desk/team-zone"),
    enabled: Boolean(business?._id),
    staleTime: 30_000,
  });
  return (q.data ? teamZoneFrom(q.data.hoursTimeZone, q.data.businessTimeZone) : null) ?? teamTimeZone();
}
