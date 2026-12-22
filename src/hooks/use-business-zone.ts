"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { deskKeys } from "@/hooks/use-desk-settings";
import { teamTimeZone, teamZoneFrom } from "@/lib/team-time-zone";
import type { TeamZoneResponse } from "@/lib/inbox-desk";

/**
 * The business's own time zone, or `undefined` while the answer is still on its way: for a page that dates a line and must not guess a day from the held zone in the meantime
 * (the campaign page). If the read fails (or its first try has), the held zone (India time by default) is used, as in `useBusinessZone`.
 */
export function useBusinessZoneOrUnknown(): string | undefined {
  const { business } = useAuth();
  const biz = business?._id ?? "none";
  const enabled = Boolean(business?._id);
  const q = useQuery({
    queryKey: deskKeys.zone(biz),
    queryFn: () => api.get<TeamZoneResponse>("/v1/inbox-desk/team-zone"),
    enabled,
    staleTime: 30_000,
    // One retry, not the default three: a failed read must not keep a page waiting for the held zone for about 7 seconds.
    retry: 1,
  });
  // Pending only while the FIRST try has not failed: after a failed try the read counts as failed and the held zone is used (the retry may still bring the real one).
  if (enabled && q.isPending && q.failureCount === 0) return undefined;
  return (q.data ? teamZoneFrom(q.data.hoursTimeZone, q.data.businessTimeZone) : null) ?? teamTimeZone();
}

/**
 * The business's own time zone, read from the same answer (and the same cache entry) `useTeamClock` reads, without that hook's Inbox weight: for a page that only
 * needs to date a line in the business's zone (Drive's "Made …"). Until the answer arrives, or if it fails, the held zone (India time by default) is used.
 */
export function useBusinessZone(): string {
  return useBusinessZoneOrUnknown() ?? teamTimeZone();
}
