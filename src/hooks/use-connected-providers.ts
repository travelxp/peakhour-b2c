"use client";

import { useMemo } from "react";
import { listedProviders } from "@/lib/channel-connection";
import { useContentHubIntegrations } from "@/hooks/use-content-hub-integrations";
import { useAuth } from "@/providers/auth-provider";

/**
 * The providers this business is connected to, for the sidebar's Channels group and each channel page's health line. One shared read
 * (the Content hub's list, the one Create reads), judged by the shared connection rule (`lib/channel-connection.ts`), so the sidebar costs no request of its own.
 * `providers` is undefined while loading and when the read failed (the sidebar then lists no channel, never a wrong one); `error` says which.
 */
export function useConnectedProviders(): { providers: ReadonlySet<string> | undefined; isLoading: boolean; error: boolean } {
  const { isAuthenticated } = useAuth();
  const q = useContentHubIntegrations({ enabled: isAuthenticated });
  const providers = useMemo(() => (q.data ? listedProviders(q.data) : undefined), [q.data]);
  return { providers, isLoading: q.isLoading, error: q.isError };
}
