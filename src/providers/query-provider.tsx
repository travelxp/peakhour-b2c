"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { ME_KEY, resetEarlyMe } from "@/lib/auth-session";
import type { MeResponse } from "@/lib/auth";
import { followOtherTabs, getSession, onSessionForgotten, writeSession } from "@/lib/session-store";

function makeQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30 * 1000, // 30s for dashboard data
        retry: 1,
      },
    },
  });
}

let browserClient: QueryClient | undefined;
let seeding = false; // the seed below came from the session store: writing it back would update the header while React renders

/**
 * ★ONE CLIENT PER TAB, not per provider (audit 2026-12-31). The providers now sit in several layouts (dashboard, sign-in,
 * onboarding...), and moving between them must keep the cache as the single root provider did. The server gets a new one per render.
 */
export function getQueryClient(): QueryClient {
  if (typeof window === "undefined") return makeQueryClient();
  if (!browserClient) {
    const client = (browserClient = makeQueryClient());
    client.getQueryCache().subscribe(({ type, query }) => {
      if (seeding || type !== "updated" || query.queryKey[0] !== ME_KEY[0]) return;
      const { status, data, dataUpdatedAt } = query.state;
      if (status === "success") writeSession(data as MeResponse | null, dataUpdatedAt);
    });
    onSessionForgotten(() => client.clear());
    followOtherTabs();
  }
  // A public page read /me after the cache did (or before there was a cache).
  const { data, at } = getSession();
  if (data !== undefined && at > (browserClient.getQueryState(ME_KEY)?.dataUpdatedAt ?? 0)) {
    // ★A seeded query does not fetch, so a request primed before this answer would wait for the next re-read and answer it with old state.
    resetEarlyMe();
    seeding = true;
    browserClient.setQueryData(ME_KEY, data, { updatedAt: at });
    seeding = false;
  }
  return browserClient;
}

/** Test seam. */
export function resetQueryClient(): void {
  browserClient = undefined;
}

export function QueryProvider({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(getQueryClient);

  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}
