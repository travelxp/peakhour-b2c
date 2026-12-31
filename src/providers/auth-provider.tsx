"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { switchedToastMessage } from "@/lib/connect-target";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  type AuthUser,
  type AuthOrg,
  type AuthBusiness,
  type OrgSummary,
  type BusinessSummary,
  type Entitlements,
  logout as apiLogout,
  switchOrg as apiSwitchOrg,
  switchBusiness as apiSwitchBusiness,
} from "@/lib/auth";
import {
  ME_KEY,
  ME_STALE_MS,
  cancelScopedQueries,
  fetchMe,
  meRefetchInterval,
  meRetryDelay,
  meShouldRetry,
  primeMe,
  removeScopedQueries,
  applyForeignScopeChange,
  broadcastScopeChange,
  listenScopeChange,
} from "@/lib/auth-session";
import { getSession, ownSession } from "@/lib/session-store";
import { HeaderSessionContext, type HeaderSession } from "@/providers/header-session-context";
import { APP_PATH } from "@/providers/app-routes";
import { installSupportLook, isLooking } from "@/lib/support-look";
import { Button } from "@/components/ui/button";
import { DEFAULT_NUMBER_LOCALE, setNumberLocale } from "@/lib/number-format";
import { numberLocaleForCountry } from "@/lib/locale";
import { abortScopeChange, beginScopeChange, clearAllPlanStashes } from "@/lib/plan-stash";

// Start /me as soon as this chunk is evaluated -- before React hydrates and
// before the QueryClient exists. fetchMe() hands the in-flight request to the
// query. No-op on the server.
// ★BEFORE it: when this tab is Peakhour support looking at a merchant (lib/support-look.ts), no request may leave with this browser's own session.
installSupportLook();
// ★Not when a public page has read /me or is reading it: the chunk then loads on a client navigation, the query is seeded from that
// answer, and an early request left unconsumed would answer a later re-read (after a business is pinned) with the state before it.
// ★Only on a page of the app. A link to one from a public page is prefetched, which runs this module there, and a signed-out
// visitor must not be asked who they are for it.
const publicRead = getSession();
const onAppPage = typeof window !== "undefined" && APP_PATH.test(window.location.pathname);
if (onAppPage && publicRead.data === undefined && !publicRead.loading) primeMe();

interface AuthState {
  user: AuthUser | null;
  org: AuthOrg | null;
  orgs: OrgSummary[];
  business: AuthBusiness | null;
  businesses: BusinessSummary[];
  /** Active org's entitlements snapshot from /me. Null when unavailable
   *  — every FeatureGate treats null as locked (correct safety posture). */
  entitlements: Entitlements | null;
  isLoading: boolean;
  isAuthenticated: boolean;
}

/** `announce`: toast "Now working in ..." once the switch is confirmed. Opt-in: silent switches (claim, arrival, inbox) stay silent. */
export interface SwitchOptions {
  announce?: boolean;
}

interface AuthContextValue extends AuthState {
  /** The last /me attempt failed for a reason that is NOT "signed out" (5xx,
   *  timeout, offline). The last known identity, if any, is kept. */
  isUnreachable: boolean;
  /** /me has never answered in this tab: still loading, or every attempt failed. ★Not `isUnreachable`, which is also true when a later
   *  re-check fails after the api said "signed out". */
  isSessionUnknown: boolean;
  /** Try /me again now (also retried automatically, with backoff). */
  retry: () => void;
  /** Signs out and goes to `to` (a path on this site), or /auth. Anything but a string (a click event) means /auth. */
  logout: (to?: string) => Promise<void>;
  refreshUser: () => Promise<void>;
  switchOrg: (orgId: string, opts?: SwitchOptions) => Promise<void>;
  switchBusiness: (businessId: string, opts?: SwitchOptions) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** Routes that cannot render without an identity: a blocked /me must not look like a logout there. */
const GATED_PREFIXES = ["/dashboard", "/onboarding"];

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  useEffect(() => ownSession(), []); // while mounted, this provider follows other tabs itself

  const me = useQuery({
    queryKey: ME_KEY,
    queryFn: fetchMe,
    staleTime: ME_STALE_MS,
    // A paused (offline) query would sit in "loading" forever; let it fail
    // fast into the unreachable state instead.
    networkMode: "always",
    retry: meShouldRetry,
    retryDelay: meRetryDelay,
    refetchInterval: meRefetchInterval,
  });

  const data = me.data ?? null;
  const state = useMemo<AuthState>(
    () => ({
      user: data?.user ?? null,
      org: data?.org ?? null,
      orgs: data?.orgs || [],
      business: data?.business || null,
      businesses: data?.businesses || [],
      entitlements: data?.entitlements ?? null,
      isLoading: me.isPending,
      isAuthenticated: data !== null,
    }),
    [data, me.isPending]
  );
  const isUnreachable = me.isError;
  // ★Set DURING render, before any child formats a number (an effect would run after the first paint of every figure). See lib/number-format.ts.
  // person's format, else the business country's locale; a KNOWN country with no listed locale is en-US (the currency never overrides a known country); no country at all: the currency decides (INR gives en-IN)
  setNumberLocale(
    data?.user?.preferences?.numberFormat || numberLocaleForCountry(data?.business?.country) || (data?.business?.country ? DEFAULT_NUMBER_LOCALE : undefined),
    data?.business?.currency,
  );

  // No session (signed out, expired, a 401, a failed refresh that left nothing): no unsaved plan edit may stay for the next person in this tab.
  const noSession = me.isSuccess && me.data === null; // an answer of "signed out", never a failed or pending load (an outage must not wipe the edits)
  useEffect(() => {
    if (noSession) clearAllPlanStashes();
  }, [noSession]);

  const { refetch } = me;
  const refreshUser = useCallback(async () => {
    // Errors land in the query state (isUnreachable), never thrown to callers.
    await refetch();
  }, [refetch]);
  const autoResolveAttempted = useRef(false); // declared before the effects that reset it (react-hooks/immutability)
  // Another tab switched org/business: drop what this tab cached under the old scope and re-read /me (no re-broadcast: no echo).
  useEffect(
    () =>
      listenScopeChange(() => {
        void applyForeignScopeChange(queryClient, refetch, () => {
          autoResolveAttempted.current = false;
        });
      }),
    [queryClient, refetch],
  );
  const retry = useCallback(() => {
    void refetch();
  }, [refetch]);

  // Auto-resolve a single-business org. If the JWT cookie has no
  // businessId (or a stale one) but the user has exactly one business
  // in the active org, pin it server-side so business-scoped actions
  // (Analyse, Sync, etc.) don't dead-end on "Pick a business first."
  // Multi-business orgs are left to the user — the BusinessSwitcher
  // dropdown handles that case.
  //
  // Mirrors switchBusiness's cache management: cancel in-flight queries
  // that fired against the previous (no-business) scope, clear cached
  // empty results so the next render refetches with the new scope.
  //
  // Race-with-manual-pick is not a concern here: single-business orgs
  // (the only case this effect fires for) render the BusinessSwitcher
  // as a read-only name display — there's no dropdown to click — so
  // the user cannot race the auto-resolve.
  //
  // Latch policy: latched true on attempt; we do NOT reset on catch.
  // A deterministic 4xx (e.g. business soft-deleted between getMe and
  // switch) would otherwise re-fire on every render and storm the
  // server. switchOrg resets the latch so a freshly-switched org
  // gets a clean attempt; a logout/login cycle remounts the provider,
  // resetting the ref naturally.
  useEffect(() => {
    if (autoResolveAttempted.current) return;
    if (state.isLoading || !state.isAuthenticated) return;
    if (state.business) return;
    if (state.businesses.length !== 1) return;
    autoResolveAttempted.current = true;
    let cancelled = false;
    (async () => {
      try {
        await cancelScopedQueries(queryClient);
        if (cancelled) return;
        await apiSwitchBusiness(state.businesses[0]._id);
        broadcastScopeChange(); // another tab holding the old (no-business) scope must follow
        if (cancelled) return;
        removeScopedQueries(queryClient);
        await refreshUser();
      } catch {
        // Latched — see comment block above. Re-mount to retry.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    state.isLoading,
    state.isAuthenticated,
    state.business,
    state.businesses,
    refreshUser,
    queryClient,
  ]);

  const leaving = useRef<Promise<void> | null>(null);
  // One at a time: a second press while one is out gets the first one's answer.
  // ★The latest destination asked for wins: the claim page's "Use another email" lands on its sign-in link even when another
  // press got there first. A press with none (a menu item hands over its click event) leaves it alone.
  const destination = useRef<string | undefined>(undefined);
  const logout = useCallback((to?: string) => {
    if (typeof to === "string") destination.current = to;
    // Everything this tab does once the person is signed out: after the api's confirmation, or when /me says so after all.
    const leaveSignedOut = async (to?: string) => {
      // ★Only once it is known (review of #1224): from here plan pages still open neither send nor stash. While
      // the request is out they still do, so leaving one loses nothing if the sign-out then fails; a stash made meanwhile is
      // cleared below, and a save sent meanwhile is the same person's, in the same workspace.
      beginScopeChange();
      broadcastScopeChange(); // the other tabs are signed out too (the cookie is shared)
      // Drop the scoped caches and answer "signed out" in the me query itself --
      // clear() would also drop the me query its observer is still holding.
      await queryClient.cancelQueries({ queryKey: ME_KEY });
      removeScopedQueries(queryClient);
      clearAllPlanStashes(); // unsaved plan edits belong to the person who signed out
      queryClient.setQueryData(ME_KEY, null);
      clearAllPlanStashes(); // and again once the signed-out answer is in (the pages' own cleanups have run)
      // Reset the auto-resolve latch so the next login (which may share
      // this provider instance if the layout doesn't unmount) gets a
      // clean attempt. router.push("/auth") doesn't guarantee remount.
      autoResolveAttempted.current = false;
      router.push(to ?? "/auth");
    };
    const signOut = async () => {
      // a look has no session to sign out of, and the staff member's own one in other tabs stays
      if (isLooking()) return (await import("@/lib/support-look-run")).endLook();
      try {
        await apiLogout();
      } catch {
        // ★The cookie may still be live, so nothing here may act signed out (review of #1223, 2026-12-31): the person stays
        // where they are and is told.
        const told = toast.error("Couldn't sign out. Please try again.");
        const to = destination.current;
        // The api may have done it and only the answer was lost: read /me again. Not awaited, so a slow one holds no press.
        void queryClient.invalidateQueries({ queryKey: ME_KEY }).then(() => {
          if (queryClient.getQueryData(ME_KEY) !== null) return;
          toast.dismiss(told);
          return leaveSignedOut(to);
        });
        return;
      }
      await leaveSignedOut(destination.current);
    };
    return (leaving.current ??= signOut().finally(() => {
      leaving.current = null;
      destination.current = undefined;
    }));
  }, [router, queryClient]);

  // Cache scope: most queries (jobs, content stats, integrations, …) are
  // implicitly scoped to the active org/business via the auth cookie. When
  // the user switches scope, the cached results from the previous scope
  // would otherwise leak into the new view for up to staleTime — including
  // private jobs from another business. cancelQueries() first so any
  // in-flight fetch from the OLD scope can't land post-clear and
  // re-populate the cache; then clear() drops everything; then refresh
  // pulls the new auth state which the next render's queries pick up.
  // CX-1: say where the user now is, from the /me the switch just refetched.
  // Only on an opted-in switch (`announce`), only when the cached /me really
  // is the workspace that was asked for (a failed refetch leaves the OLD one
  // cached, and that must never be named), and for an org switch only once
  // the business is known: pinned, or the org's only business; an org with
  // several unpinned businesses names the organization alone.
  const announceWorkspace = useCallback(
    (want: { orgId?: string; businessId?: string }) => {
      const fresh = queryClient.getQueryData<{
        org?: AuthOrg | null;
        business?: AuthBusiness | null;
        businesses?: BusinessSummary[];
      }>(ME_KEY);
      if (!fresh) return;
      if (want.orgId && fresh.org?._id !== want.orgId) return;
      if (want.businessId && fresh.business?._id !== want.businessId) return;
      const only = fresh.businesses?.length === 1 ? fresh.businesses[0] : null;
      const name = fresh.business?.name ?? (want.orgId ? only?.name : null);
      if (want.businessId && !name) return;
      toast.success(switchedToastMessage(name, fresh.org?.name));
    },
    [queryClient]
  );

  const switchOrg = useCallback(
    async (orgId: string, opts?: SwitchOptions) => {
      const token = beginScopeChange(); // before anything else: an open plan page must not send or stash from here on
      try {
        await cancelScopedQueries(queryClient);
        await apiSwitchOrg(orgId);
        broadcastScopeChange(); // right after the server switched: other tabs must not keep acting on the old scope while this one refetches
      } catch (e) {
        abortScopeChange(token); // nothing changed: the person is still where they were
        throw e;
      }
      removeScopedQueries(queryClient);
      clearAllPlanStashes(); // and the workspace they were made in
      // Reset the auto-resolve latch — the new org may be a single-
      // business org that needs its own pinning round-trip.
      autoResolveAttempted.current = false;
      await refreshUser();
      clearAllPlanStashes(); // again, after the page that was open has unmounted
      if (opts?.announce) announceWorkspace({ orgId });
    },
    [refreshUser, queryClient, announceWorkspace]
  );

  const switchBusiness = useCallback(
    async (businessId: string, opts?: SwitchOptions) => {
      const token = beginScopeChange();
      try {
        await cancelScopedQueries(queryClient);
        await apiSwitchBusiness(businessId);
        broadcastScopeChange();
      } catch (e) {
        abortScopeChange(token);
        throw e;
      }
      removeScopedQueries(queryClient);
      clearAllPlanStashes();
      // Symmetric with switchOrg: if the backend later invalidates
      // this pin and refreshUser returns business=null while the lone
      // business remains, auto-resolve should be free to recover.
      autoResolveAttempted.current = false;
      await refreshUser();
      clearAllPlanStashes();
      if (opts?.announce) announceWorkspace({ businessId });
    },
    [refreshUser, queryClient, announceWorkspace]
  );

  const blocked =
    isUnreachable &&
    !state.user &&
    GATED_PREFIXES.some((p) => pathname === p || pathname?.startsWith(p + "/"));

  // ★ONE OBJECT PER ANSWER (audit 2026-12-31). This provider reads usePathname, so it renders on every navigation; an object built
  // inline was new each time and re-rendered every useAuth() consumer with it. Every entry is state or a useCallback; a new one must be too.
  // A consumer that needs to render on navigation subscribes to the path itself. setNumberLocale above stays outside: it runs every render.
  const isSessionUnknown = me.data === undefined;
  const value = useMemo<AuthContextValue>(
    () => ({
      ...state,
      isUnreachable,
      isSessionUnknown,
      retry,
      logout,
      refreshUser,
      switchOrg,
      switchBusiness,
    }),
    [state, isUnreachable, isSessionUnknown, retry, logout, refreshUser, switchOrg, switchBusiness]
  );

  const header = useMemo<HeaderSession>(
    () => ({ user: state.user, isAuthenticated: state.isAuthenticated, isLoading: state.isLoading, isSessionUnknown, logout }),
    [state, isSessionUnknown, logout]
  );

  return (
    <AuthContext.Provider value={value}>
      <HeaderSessionContext.Provider value={header}>
      {blocked ? (
        <div className="flex min-h-screen items-center justify-center">
          <div className="space-y-4 text-center" role="alert">
            <p className="text-sm text-muted-foreground">
              We could not reach Peakhour. Your session is fine — we are
              trying again automatically.
            </p>
            <Button onClick={retry} disabled={me.isFetching}>
              {me.isFetching ? "Retrying..." : "Retry now"}
            </Button>
          </div>
        </div>
      ) : (
        children
      )}
      {isUnreachable && state.user ? (
        <div
          role="status"
          className="fixed bottom-4 left-4 z-50 flex items-center gap-3 rounded-md border bg-background px-3 py-2 text-sm shadow-md"
        >
          <span className="text-muted-foreground">
            Reconnecting to Peakhour...
          </span>
          <Button size="sm" variant="outline" onClick={retry} disabled={me.isFetching}>
            Retry
          </Button>
        </div>
      ) : null}
      </HeaderSessionContext.Provider>
    </AuthContext.Provider>
  );
}

/** `useAuth` for a component that also renders without an AuthProvider (a null answer, not a throw). */
export function useOptionalAuth(): AuthContextValue | null {
  return useContext(AuthContext);
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
