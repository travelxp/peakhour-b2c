"use client";

import { useQuery } from "@tanstack/react-query";
import { deskKeys } from "@/hooks/use-desk-settings";
import { useDashboardOrg } from "@/hooks/use-dashboard-org";
import { api } from "@/lib/api";
import type { TeamZoneResponse } from "@/lib/inbox-desk";
import { isReadableZone, resolveBusinessZone } from "@/lib/business-zone";
import { useAuth } from "@/providers/auth-provider";

/**
 * The zone a screen reads "today" and clock times in: the BUSINESS's (the same `/team-zone` query the Inbox uses, cached once), then a default for the business's country, then the browser's.
 * Nobody has a personal zone: Settings > General's picker is the business's, and it is the one value. (Drive's `useBusinessZone` is the held-zone variant for a line that must never be empty.)
 */
export type WhenZoneStatus = "pending" | "ready" | "error";

/** The zone and how far it got: `pending` while a read is outstanding, `error` when the zone read FAILED with nothing to show (the zone is then null, never a country or browser guess), else `ready`. */
export function useWhenZoneState(): { zone: string | null; status: WhenZoneStatus; retry: () => void } {
  const { business } = useAuth();
  const q = useQuery({
    queryKey: deskKeys.zone(business?._id ?? "none"),
    queryFn: () => api.get<TeamZoneResponse>("/v1/inbox-desk/team-zone"),
    enabled: Boolean(business?._id),
    staleTime: 30_000,
  });
  const orgQ = useDashboardOrg();
  const retry = () => void q.refetch();
  const org = orgQ.data;
  const country = org?.address?.country ?? org?.location?.country ?? null;
  const browser = typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : null;
  // ★A FAILED READ IS AN ERROR, NEVER A GUESS: with no zone answer to fall back on, the zone is unknown (null) and callers say so. The country and the browser are defaults for a business that has no zone
  //  CHOSEN, not stand-ins for one we could not read: a "today" guessed from them could be a day off, and would be saved as the business's own.
  if (business?._id && q.isError && !q.data) return { zone: null, status: "error", retry };
  // ★NO "TODAY" UNTIL THE ZONE QUERY SETTLES: a guess made while it loads would be a day off for a business on the other side of the date line, and would then jump
  if (business?._id && q.isPending) return { zone: null, status: "pending", retry };
  // ★AND NOT WHILE THE COUNTRY IS STILL UNKNOWN when the business has no readable zone of its own: the country decides the default, and a guess made before it arrives would flip when it does
  if (!isReadableZone(q.data?.businessTimeZone) && orgQ.isPending) return { zone: null, status: "pending", retry };
  return { zone: resolveBusinessZone(q.data?.businessTimeZone, country, browser), status: "ready", retry };
}

export function useWhenZone(): string | null {
  return useWhenZoneState().zone;
}
