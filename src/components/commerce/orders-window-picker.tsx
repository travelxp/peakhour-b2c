"use client";

import { useQuery } from "@tanstack/react-query";
import { WindowPicker } from "@/components/console/window-picker";
import { deskKeys } from "@/hooks/use-desk-settings";
import { api } from "@/lib/api";
import type { TeamZoneResponse } from "@/lib/inbox-desk";
import { isKnownZone } from "@/lib/team-time-zone";
import { useAuth } from "@/providers/auth-provider";

/**
 * "Today" for the Orders page's window: the BUSINESS's own time zone (the shared time-zone picker's setting, read from the same `/team-zone` query the Inbox uses, so it is cached
 * once). While that loads, or when the business has set none, the signed-in person's saved zone, else the browser's. The api clamps a custom range's `to` in the business zone too.
 */
export function useOrdersZone(): string | null {
  const { user, business } = useAuth();
  const q = useQuery({
    queryKey: deskKeys.zone(business?._id ?? "none"),
    queryFn: () => api.get<TeamZoneResponse>("/v1/inbox-desk/team-zone"),
    enabled: Boolean(business?._id),
    staleTime: 30_000,
  });
  const biz = q.data?.businessTimeZone;
  if (isKnownZone(biz)) return biz.trim();
  return user?.preferences?.timezone || (typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : null) || null;
}

/** The Orders page's picker: Custom allowed, no future dates, no compare. */
export function OrdersWindowPicker() {
  return <WindowPicker compare={false} noFuture timeZone={useOrdersZone()} />;
}
