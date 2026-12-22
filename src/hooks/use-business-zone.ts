"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { deskKeys } from "@/hooks/use-desk-settings";
import { useBusinessZoneValue } from "@/providers/business-zone-provider";
import { isKnownZone, teamZoneFrom } from "@/lib/team-time-zone";
import type { TeamZoneResponse } from "@/lib/inbox-desk";

/**
 * The business's own time zone and whether the answer is in (TZONE review). `zone` is null until the api has answered for the business on screen, and stays null if the read fails:
 * ★A SCREEN THAT WRITES A TIME (a plan, a recurring rule, a publish) waits for `ready` and shows `failed` with `retry`, and never writes under a held "UTC". Same query key as `useTeamClock`.
 */
export function useBusinessZoneState(): { zone: string | null; ready: boolean; failed: boolean; /** The api answered and the business has NO zone (not chosen, none derived): the person must choose one. */ unset: boolean; retry: () => void } {
  const { business } = useAuth();
  const biz = business?._id ?? "none";
  const q = useQuery({
    queryKey: deskKeys.zone(biz),
    queryFn: () => api.get<TeamZoneResponse>("/v1/inbox-desk/team-zone"),
    enabled: Boolean(business?._id),
    staleTime: 30_000,
  });
  const zone = q.data ? teamZoneFrom(q.data.hoursTimeZone, q.data.businessTimeZone) : null;
  // an answer that names no zone at all reads as UTC in teamZoneFrom: it is NOT a business zone, so it is not ready
  const known = q.data && (isKnownZone(q.data.businessTimeZone) || isKnownZone(q.data.hoursTimeZone)) ? zone : null;
  return { zone: known, ready: known !== null, failed: q.isError && !q.data, unset: Boolean(q.data) && known === null, retry: () => void q.refetch() };
}

/**
 * The business's own time zone for DISPLAY (Drive's "Made ..."): the dashboard provider's answer (its own zone, else its country's single zone), or null while it is read, when it failed, or when the business has none.
 * ★Do not WRITE a time from this: use `useBusinessZoneState`.
 */
export function useBusinessZone(): string | null {
  // ★THE ONE RESOLVED ZONE (the dashboard's provider): the business's own, else its single-zone country's, else null. NEVER UTC, never the browser's, and no zone of its own to guess: a caller with null shows no date, or the "Zone not set" mark.
  // /team-zone answers it itself (the api already resolves a single-zone country); the provider adds the country default when that answer is empty
  const own = useBusinessZoneState().zone;
  const resolved = useBusinessZoneValue();
  return own ?? resolved;
}
