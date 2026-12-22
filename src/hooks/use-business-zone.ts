"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { deskKeys } from "@/hooks/use-desk-settings";
import { teamTimeZone, teamZoneFrom } from "@/lib/team-time-zone";
import type { TeamZoneResponse } from "@/lib/inbox-desk";

/**
 * The business's own time zone, or `undefined` until the answer is final (data, a final error, offline): for a page that dates a line and must not guess a day from the held zone in the meantime
 * (the campaign page). If the read finally fails, the held zone (India time by default) is used, as in `useBusinessZone`.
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
  });
  // ★UNKNOWN ONLY UNTIL THE ANSWER IS FINAL, AND NEVER AGAIN. The page must not guess a day and then flip it: while the first read is still being tried (a failed try that will be
  // retried counts as still being tried) the zone is unknown. It is settled once there is data, or the failure is final (isError), or the read is paused (the device is offline), or
  // there is no business. A settled page never goes back to unknown (a refetch keeps the zone it had), so state remembers it.
  const [settled, setSettled] = useState(false);
  const final = !enabled || q.data !== undefined || q.isError || (q.isPending && q.fetchStatus === "paused");
  if (final && !settled) setSettled(true);
  if (!final && !settled) return undefined;
  return (q.data ? teamZoneFrom(q.data.hoursTimeZone, q.data.businessTimeZone) : null) ?? teamTimeZone();
}

/**
 * The business's own time zone, read from the same answer (and the same cache entry) `useTeamClock` reads, without that hook's Inbox weight: for a page that only
 * needs to date a line in the business's zone (Drive's "Made …"). Until the answer arrives, or if it fails, the held zone (India time by default) is used.
 */
export function useBusinessZone(): string {
  return useBusinessZoneOrUnknown() ?? teamTimeZone();
}
