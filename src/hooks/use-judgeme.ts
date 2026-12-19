"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { useActiveStore } from "@/providers/active-store-provider";
import { judgemePaths, type JudgeMeState } from "@/lib/api/commerce-judgeme";
import { CONSOLE_KEY } from "@/hooks/use-commerce-console";

/** Judge.me's state for the active store, and the connect and disconnect writes (the generic integrations routes). A change refreshes the whole Commerce console, since the review list changes with it. */
export function useJudgeMeState() {
  const store = useActiveStore();
  const { isAuthenticated, org, business } = useAuth();
  return useQuery<JudgeMeState>({
    queryKey: [CONSOLE_KEY, "judgeme", org?._id ?? null, business?._id ?? null, store.merchantId ?? null],
    queryFn: () => api.get<JudgeMeState>(store.path(judgemePaths.state)),
    enabled: isAuthenticated && !!org?._id && !!business?._id,
    staleTime: 60_000,
    retry: false,
  });
}

export function useConnectJudgeMe(shopDomain: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (token: string) => api.post(judgemePaths.connect, { apiKey: token, config: { shopDomain } }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: [CONSOLE_KEY] }),
  });
}

export function useDisconnectJudgeMe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.delete(judgemePaths.disconnect),
    onSuccess: () => void qc.invalidateQueries({ queryKey: [CONSOLE_KEY] }),
  });
}
