"use client";

import { useCallback, useContext, useEffect, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { EMPTY_SESSION, getSession } from "@/lib/session-store";
import { endSession, ensureSession, retrySession, subscribeSession, wantSession } from "@/lib/session-read";
import { HeaderSessionContext, type HeaderSession } from "@/providers/header-session-context";

/**
 * The header's session, with or without AuthProvider. ★This module must not import auth-provider or react-query: every public
 * page ships it (public-bundle-imports.test.ts).
 * `wanted` is false for the legal pages' header, which shows nothing about the person and so asks nothing. `hinted` is false when
 * the server saw no session cookie.
 */
export function useHeaderSession(wanted: boolean, hinted = true): HeaderSession & {
  /** A public page knows the person but the last check failed. AuthProvider draws its own notice. */
  reconnecting: boolean;
  retrying: boolean;
  retry: () => void;
} {
  const provided = useContext(HeaderSessionContext);
  const router = useRouter();
  const own = useSyncExternalStore(subscribeSession, getSession, () => EMPTY_SESSION);
  const read = wanted && provided === null;
  useEffect(() => {
    if (!read) return;
    const release = wantSession(hinted);
    ensureSession();
    return release;
  }, [read, hinted]);
  const logout = useCallback(() => {
    void endSession().then((ended) => {
      if (ended === "signed-out") router.push("/auth");
    });
  }, [router]);

  const rest = { reconnecting: false, retrying: own.loading, retry: retrySession };
  if (provided) return { ...provided, ...rest };
  return {
    user: own.data?.user ?? null,
    isAuthenticated: !!own.data,
    isLoading: own.data === undefined && !own.failed,
    isSessionUnknown: own.data === undefined,
    logout,
    ...rest,
    reconnecting: read && own.failed && !!own.data,
  };
}
