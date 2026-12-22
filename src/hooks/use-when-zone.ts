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
export function useWhenZone(): string | null {
  const { business } = useAuth();
  const q = useQuery({
    queryKey: deskKeys.zone(business?._id ?? "none"),
    queryFn: () => api.get<TeamZoneResponse>("/v1/inbox-desk/team-zone"),
    enabled: Boolean(business?._id),
    staleTime: 30_000,
  });
  const orgQ = useDashboardOrg();
  const org = orgQ.data;
  const country = org?.address?.country ?? org?.location?.country ?? null;
  const browser = typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : null;
  // ★NO "TODAY" UNTIL THE ZONE QUERY SETTLES: a guess made while it loads would be a day off for a business on the other side of the date line, and would then jump
  if (business?._id && q.isPending) return null;
  // ★AND NOT WHILE THE COUNTRY IS STILL UNKNOWN when the business has no readable zone of its own: the country decides the default, and a guess made before it arrives would flip when it does
  if (!isReadableZone(q.data?.businessTimeZone) && orgQ.isPending) return null;
  return resolveBusinessZone(q.data?.businessTimeZone, country, browser);
}
