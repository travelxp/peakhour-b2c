"use client";

import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { deskKeys } from "@/hooks/use-desk-settings";
import { useDashboardOrg } from "@/hooks/use-dashboard-org";
import { api } from "@/lib/api";
import type { TeamZoneResponse } from "@/lib/inbox-desk";
import { isReadableZone, resolveBusinessZone } from "@/lib/business-zone";
import { useAuth } from "@/providers/auth-provider";

/**
 * The zone a screen reads "today" and clock times in: the BUSINESS's (the same `/team-zone` query the Inbox uses, cached once; the api answers its own setting, else its store's), then a default for the business's country.
 * NEVER THE BROWSER'S for a business, and nobody has a personal zone: Settings > General's picker is the business's, and it is the one value. (Drive's `useBusinessZone` is the held-zone variant for a line that must never be empty.)
 */
export type WhenZoneStatus = "pending" | "ready" | "error";

export interface WhenZoneState {
  zone: string | null;
  status: WhenZoneStatus;
  /** A business is open, its zone was read, and it holds none (no setting, no store zone, no country default): Settings > General asks it to pick one. */
  unset: boolean;
  retry: () => void;
}

/** The zone and how far it got: `pending` while a read is outstanding, `error` when the zone read FAILED with nothing to show (the zone is then null, never a guess), else `ready`. With NO business open it is `ready` with no zone: there is nothing to wait for, and the page's own "pick a business" state draws. */
export function useWhenZoneState(): WhenZoneState {
  const { business } = useAuth();
  const q = useQuery({
    queryKey: deskKeys.zone(business?._id ?? "none"),
    queryFn: () => api.get<TeamZoneResponse>("/v1/inbox-desk/team-zone"),
    enabled: Boolean(business?._id),
    staleTime: 30_000,
    // ★ONE RETRY, NOT THREE: a failed zone read says so after one more try rather than holding date text on a placeholder for many seconds
    retry: 1,
  });
  // ★THE ORG IS READ ONLY WHEN `/team-zone` ANSWERED WITH NO ZONE (8b): a business whose zone the api resolved (chosen, store, owner, or its single-zone country) never waits on, nor pays for, /dashboard/org. The country decides the default only for an answer that carries none.
  const needsCountry = Boolean(business?._id) && Boolean(q.data) && !isReadableZone(q.data?.businessTimeZone);
  const orgQ = useDashboardOrg({ enabled: needsCountry });
  const { refetch: refetchZone } = q;
  const { refetch: refetchOrg, isError: orgFailed } = orgQ;
  const retry = useCallback(() => {
    void refetchZone();
    if (orgFailed) void refetchOrg();
  }, [refetchZone, refetchOrg, orgFailed]);
  // ★NO BUSINESS, NOTHING TO WAIT FOR: the query is disabled (it would stay "pending" for ever), so say "ready, no zone" and let the page draw its own "pick a business" state.
  if (!business?._id) return { zone: null, status: "ready", unset: false, retry };
  const org = orgQ.data;
  const country = org?.address?.country ?? org?.location?.country ?? null;
  // ★A FAILED READ IS AN ERROR, NEVER A GUESS: with no zone answer to fall back on, the zone is unknown (null) and callers say so. The country is a default for a business that has no zone
  //  CHOSEN, not a stand-in for one we could not read: a "today" guessed from it could be a day off, and would be saved as the business's own.
  if (q.isError && !q.data) return { zone: null, status: "error", unset: false, retry };
  // ★NO "TODAY" UNTIL THE ZONE QUERY SETTLES: a guess made while it loads would be a day off for a business on the other side of the date line, and would then jump
  if (q.isPending) return { zone: null, status: "pending", unset: false, retry };
  // ★AND NOT WHILE THE COUNTRY IS STILL UNKNOWN when the business has no readable zone of its own: the country decides the default, and a guess made before it arrives would flip when it does
  if (!isReadableZone(q.data?.businessTimeZone) && orgQ.isPending) return { zone: null, status: "pending", unset: false, retry };
  // ★THE ORG READ FAILED and the business holds no readable zone of its own: the country (the default) is unknown, so "no zone" would be a guess dressed as "unset". It is an ERROR, never unset.
  if (!isReadableZone(q.data?.businessTimeZone) && orgQ.isError && !orgQ.data) return { zone: null, status: "error", unset: false, retry };
  const zone = resolveBusinessZone(q.data?.businessTimeZone, country);
  return { zone, status: "ready", unset: zone === null, retry };
}

export function useWhenZone(): string | null {
  return useWhenZoneState().zone;
}
