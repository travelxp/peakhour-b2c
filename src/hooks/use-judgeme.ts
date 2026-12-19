"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { useActiveStore } from "@/providers/active-store-provider";
import { judgemePaths, type JudgeMeState } from "@/lib/api/commerce-judgeme";
import { CONSOLE_KEY } from "@/hooks/use-commerce-console";
import { LIST_KEY, SUMMARY_KEY } from "@/hooks/use-commerce-reputation";

/** A connect or a disconnect changes the reviews the page lists and the figures over them, and the integrations list: all of it is read again. */
function refreshAll(qc: ReturnType<typeof useQueryClient>) {
  for (const key of [CONSOLE_KEY, SUMMARY_KEY, LIST_KEY, "integrations-list"]) void qc.invalidateQueries({ queryKey: [key] });
}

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
    // while Judge.me has paused reading, the state is read again when the pause ends, so the banner does not outlive it
    refetchInterval: (q) => {
      const until = q.state.data?.pausedUntil ? Date.parse(q.state.data.pausedUntil) : NaN;
      return Number.isNaN(until) ? false : Math.max(until - Date.now(), 1_000) + 1_000;
    },
  });
}

/** The api connects the ACTIVE store (its own domain, the role gate and no brand-fit check): the page sends only the token and the store it is on. */
export function useConnectJudgeMe() {
  const store = useActiveStore();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (token: string) => api.post(store.path(judgemePaths.connect), { token }),
    onSuccess: () => refreshAll(qc),
  });
}

export function useDisconnectJudgeMe() {
  const store = useActiveStore();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.delete(store.path(judgemePaths.disconnect)),
    onSuccess: () => refreshAll(qc),
  });
}
