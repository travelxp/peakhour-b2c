"use client";

import { useQuery } from "@tanstack/react-query";
import { contentHubIntegrationsQuery } from "@/lib/nav-queries";
import { useAuth } from "@/providers/auth-provider";

/**
 * The connections list every channel surface reads, keyed to the org and business it was read for (a switch of either is a fresh read, never the other business's list).
 * `enabled` is for a caller that reads only when something is open.
 */
export function useContentHubIntegrations(opts?: { enabled?: boolean }) {
  const { org, business } = useAuth();
  return useQuery({ ...contentHubIntegrationsQuery(org?._id, business?._id), enabled: opts?.enabled ?? true });
}
