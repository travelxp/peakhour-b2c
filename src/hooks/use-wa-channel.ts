"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import type { MessageList, NumberHealth, WaResults } from "@/lib/wa-channel";

/** `GET /v1/meta/whatsapp/connection`: what the page needs to say who is connected. */
export interface WaConnection {
  connected: boolean;
  status?: string;
  needsReauth?: boolean;
  name?: string;
  phoneNumber?: string;
  notice?: string;
}

const META = "/v1/meta/whatsapp";

function useScope() {
  const { isAuthenticated, org, business } = useAuth();
  return { enabled: isAuthenticated && !!org?._id && !!business?._id, org: org?._id ?? null, biz: business?._id ?? null };
}

export function useWaConnection() {
  const s = useScope();
  return useQuery<WaConnection>({ queryKey: ["wa-channel", "connection", s.org, s.biz], queryFn: () => api.get<WaConnection>(`${META}/connection`), enabled: s.enabled });
}

/** Every message the business can send, one row each. A minute stale is fine: Meta's answers arrive by webhook and cron. */
export function useMessageList() {
  const s = useScope();
  return useQuery<MessageList>({
    queryKey: ["wa-channel", "messages", s.org, s.biz],
    queryFn: () => api.get<MessageList>(`${META}/message-list`),
    enabled: s.enabled,
    staleTime: 60_000,
    // while Meta is reading something, look again every minute so an answer shows without a reload
    refetchInterval: (q) => ((q.state.data?.counts.meta ?? 0) > 0 ? 60_000 : false),
  });
}

export function useWaResults(days = 28) {
  const s = useScope();
  return useQuery<WaResults>({ queryKey: ["wa-channel", "results", s.org, s.biz, days], queryFn: () => api.get<WaResults>(`${META}/results`, { days: String(days) }), enabled: s.enabled, staleTime: 5 * 60_000 });
}

/**
 * The health of the number: served from the connection's cache, so a page open costs Meta a call once every 6 hours at most.
 * "checking" (another request is reading Meta) is looked at again in a few seconds. A refusal is an error to show, never "no rating".
 */
export function useNumberHealth() {
  const s = useScope();
  return useQuery<NumberHealth | null>({
    queryKey: ["wa-channel", "number-health", s.org, s.biz],
    queryFn: async () => {
      const r = await api.get<NumberHealth | { connected: false }>(`${META}/number-health`);
      return r.connected ? r : null;
    },
    enabled: s.enabled,
    staleTime: 5 * 60_000,
    retry: false,
    refetchInterval: (q) => (q.state.data?.state === "checking" ? 3_000 : false),
  });
}

export interface StudioMessage {
  _id: string;
  name: string;
  language: string;
  category: "UTILITY" | "MARKETING" | "AUTHENTICATION";
  status: "draft" | "submitted" | "approved" | "rejected" | "paused" | "disabled";
  components?: { header?: { format: string; text?: string }; body?: { text: string }; footer?: { text: string }; buttons?: Array<{ type: string; text: string; url?: string; example?: string }>; variables?: Array<{ label: string; example: string }> };
  rejectionReason?: string;
  updatedAt?: string;
  updatedByName?: string;
  createdByName?: string;
}

/** One message by id. A 404 is "this message is gone", not an error to retry. */
export function useStudioMessage(id: string | undefined) {
  const s = useScope();
  return useQuery<StudioMessage | null>({
    queryKey: ["wa-channel", "message", s.org, s.biz, id],
    enabled: s.enabled && !!id,
    retry: false,
    queryFn: async () => {
      try {
        return (await api.get<{ template: StudioMessage }>(`${META}/studio/templates/${id}`)).template;
      } catch (e) {
        if ((e as { status?: number }).status === 404) return null;
        throw e;
      }
    },
  });
}
