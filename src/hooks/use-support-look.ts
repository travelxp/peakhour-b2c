"use client";

import { useSyncExternalStore } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supportLookApi } from "@/lib/api/support-look";
import { lookState, serverLookState, subscribeLook, type LookState } from "@/lib/support-look";
import { useAuth } from "@/providers/auth-provider";

/** Whether this tab is Peakhour support looking at a merchant's Dashboard. */
export const useLookState = (): LookState => useSyncExternalStore(subscribeLook, lookState, serverLookState);

/** Only an owner or admin lets support look, or stops it. The api checks it again. */
export function useMayAnswerLook(): boolean {
  const { orgs, org } = useAuth();
  const role = orgs.find((o) => o._id === org?._id)?.role;
  return role === "owner" || role === "admin";
}

const key = (id: string) => ["support", "look", id] as const;

export function useTicketLook(id: string) {
  return useQuery({ queryKey: key(id), queryFn: () => supportLookApi.ticket(id), staleTime: 15_000, refetchInterval: (q) => (q.state.data?.state === "allowed" ? 30_000 : false) });
}
export function useAllowedLooks() {
  return useQuery({ queryKey: key("allowed"), queryFn: supportLookApi.allowed, staleTime: 15_000 });
}
export function useAnswerLook(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (action: "allow" | "stop") => supportLookApi.answer(id, action),
    onSuccess: (now) => {
      qc.setQueryData(key(id), now);
      void qc.invalidateQueries({ queryKey: key("allowed") });
      void qc.invalidateQueries({ queryKey: ["support", "detail", id] });
    },
  });
}
