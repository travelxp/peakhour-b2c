"use client";

import { useSyncExternalStore } from "react";
import { onlineManager, useQuery } from "@tanstack/react-query";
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

/** One stable subscription for the online flag (a new function each render would resubscribe every time). */
const subscribeOnline = (cb: () => void) => onlineManager.subscribe(cb);
const isOnline = () => onlineManager.isOnline();

export type CampaignZone = { zone: string | undefined; status: "loading" | "ready" | "failed" | "unset"; retry: () => void };

/**
 * ★THE CAMPAIGN PAGE DATES A LINE ONLY IN THE BUSINESS'S OWN ZONE (2026-12-23, owner decision, review round 14): never the held zone (UTC, India time), never the browser's. `zone` is set only when the api named one (status
 * "ready"); while the answer is on its way it is "loading"; a read that failed (or cannot be made, offline) is "failed" with a `retry`; a business with no zone is "unset" (the person must pick
 * one). The caller shows no day in the last three states. No business is not a state here: the page checks sign-in itself.
 */
export function useCampaignZone(): CampaignZone {
  const s = useBusinessZoneState();
  const online = useSyncExternalStore(subscribeOnline, isOnline, () => true);
  if (s.ready) return { zone: s.zone ?? undefined, status: "ready", retry: s.retry };
  if (s.unset) return { zone: undefined, status: "unset", retry: s.retry };
  if (s.failed || !online) return { zone: undefined, status: "failed", retry: s.retry };
  return { zone: undefined, status: "loading", retry: s.retry };
}
