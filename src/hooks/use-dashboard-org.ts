"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { canChangeCategory, categoryLabel } from "@/lib/business-category";
import { SUBSCRIPTION_CARD_KEY } from "@/lib/api/billing-settings";

/** Shape of `/v1/dashboard/org` as relevant to plan/trial surfaces.
 *  Other fields (taxonomy, integrations, business meta) are returned by
 *  the endpoint but consumers of this hook only need plan/trial state. */
export interface DashboardOrgPlanSummary {
  name?: string;
  /** The signed-in business's own category (FR), and the labelled list the select offers; the api is the one source of the 17. */
  businessCategory?: string;
  businessType?: string | null;
  businessCategoryOptions?: Array<{ value: string; label: string }>;
  subscription?: {
    /** The org's base row's tier key, or null when no live base row covers
     *  the signed-in business (none, a Suite trial that has ended, api#1510;
     *  or one on another business, api#1553: the Suite trial and a hand-set
     *  contract are the first business's, an Enterprise contract every
     *  business's). The trial fields below follow it: an added business reads
     *  no trial. */
    plan?: string | null;
    /** Customer-facing plan name from cfg_plans. ALWAYS prefer this for display —
     *  `plan` is a machine tier key, and rendering it is what once showed
     *  customers "Commerce_assistant.Free" as their plan name. Read through
     *  `lib/plan-status`. Null exactly when `plan` is. */
    planName?: string | null;
    /** Null exactly when `plan` is (api#1553). */
    planVersion?: number | null;
    trialEndsAt?: string | null;
    trialActive?: boolean;
    trialDaysRemaining?: number;
    selfServeExtensionUsed?: boolean;
  };
  /** The signed-in business's grant, as its gates read it (api#1553); it was
   *  the org's snapshot, the union of every business. */
  entitlements?: {
    plan?: string;
    /** Falls back to `subscription.planVersion`, so null when it is (api#1553). */
    planVersion?: number | null;
    computedAt?: string | null;
    features?: string[];
  } | null;
  /** Bought lines beyond the base row — the active/trial subscriptions (Suite,
   *  Agency) of the SIGNED-IN BUSINESS (api#1510): its own rows, plus unstamped
   *  legacy rows. Empty for a business on its Suite trial or with no plan. */
  products?: Array<{
    productKey?: string | null;
    /** The business holding the line, or null for an unstamped legacy row,
     *  which every business of the org lists until its owner is known. */
    businessId: string | null;
    tier: string;
    tierVersion?: number | null;
    state: string;
    name: string;
    since?: string | null;
    /** Next charge for this product. Every product on a consolidated subscription
     *  shares one date — that shared date is what lets the page say they are
     *  billed together. Null until a gateway event has established it. */
    renewsAt?: string | null;
    /** When a scheduled cancel or plan change ends the line (D21); it then
     *  renews never, and `renewsAt` is null. */
    endsAt?: string | null;
    /** Set only on a pending-attach trial (a product added to an existing
     *  subscription): the date it starts billing. A gateway-native trial carries
     *  none, so absence does NOT mean "not trialing". */
    trialEndsAt?: string | null;
  }>;
  createdAt?: string;
  /** Settings > General: what the page reads beside the plan. `canEditGeneral` is the api's own answer (owner or admin); a reader below it gets the phone masked. */
  websiteUrl?: string | null;
  taxonomy?: { sectors?: string[] } | null;
  location?: { country?: string } | null;
  address?: { line1: string; line2?: string; city: string; region?: string; postalCode?: string; country: string } | null;
  canEditGeneral?: boolean;
  /** THE BUSINESS TIME ZONE (one value, owner or admin sets it): the zone in force for the business, and whether someone chose it. Posts, reports and quiet hours follow it, except cart reminders: their quiet hours follow the shopper's own clock (api#2768, owner 2026-12-24) and use this zone only for a shopper who cannot be placed. */
  businessTimeZone?: { timeZone?: string | null; chosen?: boolean; /** The api could not read the zone: an error with a retry, never "no zone". */ error?: boolean };
  contact?: { phone: string | null; phoneMasked: string | null; email: string | null };
  /** The buyer's billing profile as General shows it: the legal name and the ONE tax number for the address country, with its label. */
  invoiceDetails?: { legalName: string | null; taxNumber: string | null; taxNumbers?: Record<string, string>; taxLabel: string | null; billingEmail: string | null; /** The registration on file does not match the business's state (the api's words); null when it does. */ taxNotice?: string | null };
}

export interface TrialExtendResponse {
  trialEndsAt: string;
  addedDays: number;
}

/** Shared cache key — every consumer of /v1/dashboard/org reads through
 *  this so a single fetch (and the extend mutation's invalidation)
 *  refreshes the badge, the banner, and the billing page atomically. */
export const DASHBOARD_ORG_KEY = "/v1/dashboard/org";

/**
 * The cache key of one business's `/v1/dashboard/org`. ★BY BUSINESS, not only
 * by org (P4.3b): the response's lines are the signed-in business's
 * (api#1510), so the key names whose answer an entry is. `switchBusiness`
 * also clears the whole cache, so this is not what isolates a switch; it
 * keeps an entry from being read as another business's on any path that
 * does not clear (and lets the hook wait for a business, `enabled`).
 */
export function dashboardOrgKey(orgId: string | null | undefined, businessId: string | null | undefined) {
  return [DASHBOARD_ORG_KEY, orgId ?? null, businessId ?? null] as const;
}

/**
 * Read `/v1/dashboard/org` via react-query so the PlanBadge, the
 * trial-expiry banner, and the billing page share one network round-trip
 * + one cache entry per business (`dashboardOrgKey`).
 *
 * `enabled` guards prevent the fetch from firing before /me resolves
 * — the auth context's business is the gate for "we know which business
 * to fetch for" (the endpoint answers for the signed-in business).
 */
export function useDashboardOrg(opts?: { enabled?: boolean }) {
  const { org, business, isAuthenticated } = useAuth();
  return useQuery<DashboardOrgPlanSummary>({
    queryKey: dashboardOrgKey(org?._id, business?._id),
    queryFn: () => api.get<DashboardOrgPlanSummary>("/v1/dashboard/org"),
    enabled: isAuthenticated && !!org?._id && !!business?._id && (opts?.enabled ?? true),
    // 60s staleTime — plan/trial state changes infrequently. Banner +
    // badge re-render against the cached value; the extend mutation
    // invalidates the cache to force a fresh fetch immediately after
    // the grant lands.
    staleTime: 60_000,
  });
}

/**
 * Self-serve trial extension. POST /v1/dashboard/trial/extend.
 * Invalidates the dashboard/org cache on success so the badge, banner,
 * and billing page all re-render with the new trialEndsAt +
 * selfServeExtensionUsed flag.
 */
export function useExtendTrial() {
  const queryClient = useQueryClient();
  // Tight error generic: api.post() throws ApiError with a `code` field
  // mirroring the server's error taxonomy
  // (EXTENSION_ALREADY_USED / NOT_TRIALING / EXTENSION_RACE / generic).
  // Consumers map by `err.code` without unsafe casts.
  return useMutation<TrialExtendResponse, ApiError>({
    mutationFn: () => api.post<TrialExtendResponse>("/v1/dashboard/trial/extend", {}),
    onSuccess: () => {
      // Drop every cached dashboard/org regardless of org-id suffix —
      // an agency operator with multiple orgs in cache shouldn't keep
      // stale state for the org they just extended. The key is shared
      // by prefix; predicate matches that.
      queryClient.invalidateQueries({
        predicate: (q) => q.queryKey[0] === DASHBOARD_ORG_KEY,
      });
      // ★THE SUBSCRIPTION CARD SHOWS THE TRIAL'S END TOO (and whether the extension is used): it is refreshed with the org, wherever the extension was asked for
      queryClient.invalidateQueries({ queryKey: [SUBSCRIPTION_CARD_KEY] });
    },
  });
}

/** Whether the signed-in member may change the business category (an owner or admin of the active org). */
export function useCanChangeCategory(): boolean {
  const { org, orgs } = useAuth();
  return canChangeCategory(orgs.find((o) => o._id === org?._id)?.role);
}

/**
 * The business category in words, read from the shared `/v1/dashboard/org` query, so a change made anywhere (the "Your business" card
 * invalidates it) is on screen without a reload. ★NOT a page's own once-loaded copy: that goes stale while the page stays mounted.
 */
export function useBusinessCategoryLabel(): string | null {
  const { data } = useDashboardOrg();
  return categoryLabel(data?.businessCategory, data?.businessCategoryOptions);
}
