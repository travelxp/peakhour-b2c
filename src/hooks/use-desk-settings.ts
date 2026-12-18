"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import type { DeskSettingsResponse, TeamZoneResponse } from "@/lib/inbox-desk";

/** The Inbox desk's settings read, kept apart from the rest of the desk hooks so a page that needs one switch (the Assistant page) does not carry them. */

const BASE = "/v1/inbox-desk";

export const deskKeys = {
  settings: (biz: string) => ["inbox-desk", "settings", biz] as const,
  team: (org: string) => ["inbox-desk", "team", org] as const,
  tags: (biz: string) => ["inbox-desk", "tags", biz] as const,
  notes: (biz: string, threadId: string) => ["inbox-desk", "notes", biz, threadId] as const,
  zone: (biz: string) => ["inbox-desk", "team-zone", biz] as const,
  views: (biz: string) => ["inbox-desk", "views", biz] as const,
};

export function useDeskSettings() {
  const { business } = useAuth();
  const biz = business?._id ?? "none";
  return useQuery({
    queryKey: deskKeys.settings(biz),
    queryFn: () => api.get<DeskSettingsResponse>(`${BASE}/settings`),
    enabled: Boolean(business?._id),
    staleTime: 30_000,
  });
}

/**
 * Whether "Order messages only" is on, so the assistant answers order requests (change address, cancel, refund, order questions) on WhatsApp but not other chats. null = the settings have not answered: say neither.
 * An older api without the field reads as off.
 */
export function useWaOrderOnlyOn(): boolean | null {
  const { data } = useDeskSettings();
  return data ? data.whatsappOrderOnly?.on === true : null;
}

