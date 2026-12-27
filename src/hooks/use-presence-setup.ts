"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { presenceSetupApi } from "@/lib/api/presence-setup";

export const presenceSetupKey = (network: string | undefined) => ["presence-setup", network ?? "default"] as const;
export const presenceSetupVerificationKey = (network: string | undefined) => ["presence-setup-verification", network ?? "default"] as const;

/** Where the setup stands for the network the page is about. `enabled` false until the page knows the network. */
export function useSetupView(network: string | undefined, enabled = true) {
  return useQuery({ queryKey: presenceSetupKey(network), queryFn: () => presenceSetupApi.view(network), enabled, staleTime: 15_000, refetchOnWindowFocus: false });
}

/** How the network's check of the place stands, read live. Only asked once there is a place to check. */
export function useSetupVerification(network: string | undefined, enabled: boolean) {
  return useQuery({ queryKey: presenceSetupVerificationKey(network), queryFn: () => presenceSetupApi.verification(network), enabled, staleTime: 15_000, refetchOnWindowFocus: false });
}

/** After any write: the view and the check are read again. */
export function useRefreshSetup(network: string | undefined) {
  const qc = useQueryClient();
  return () => Promise.all([qc.invalidateQueries({ queryKey: presenceSetupKey(network) }), qc.invalidateQueries({ queryKey: presenceSetupVerificationKey(network) })]);
}
