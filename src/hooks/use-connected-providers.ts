"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { connectedProviders } from "@/lib/channels-nav";
import { contentHubIntegrationsQuery } from "@/lib/nav-queries";
import { useAuth } from "@/providers/auth-provider";

/**
 * The providers this business is connected to, for the sidebar's Channels group and each channel page's health line. One shared read
 * (`contentHubIntegrationsQuery`, the key the Content hub and Create already use), so the sidebar costs no request of its own.
 * `providers` is undefined while loading and when the read failed (the sidebar then lists no channel, never a wrong one); `error` says which.
 */
export function useConnectedProviders(): { providers: ReadonlySet<string> | undefined; isLoading: boolean; error: boolean } {
  const { isAuthenticated } = useAuth();
  const q = useQuery({ ...contentHubIntegrationsQuery, enabled: isAuthenticated });
  const providers = useMemo(() => (q.data ? connectedProviders(q.data.integrations) : undefined), [q.data]);
  return { providers, isLoading: q.isLoading, error: q.isError };
}
