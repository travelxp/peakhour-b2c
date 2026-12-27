import { api } from "@/lib/api";

/**
 * Typed client for the WordPress "claim a silently-connected site" flow
 * (peakhour-api wp-bridge claim/candidates + claim). The plugin's silent-connect
 * hands the WP admin a claim URL → /claim/wordpress?site=<id>&t=<token>; this
 * page exchanges the token for the candidate accounts, then attaches the site to
 * the chosen one. Both calls are cookie-authed (the user is signed in here) and
 * pass the token in the POST body (never the query string).
 */

export interface ClaimSite {
  host: string;
  /** The site's own title, when the plugin has sent it. */
  name?: string | null;
  siteUrl: string;
  adminEmail: string | null;
}

export interface ClaimOrg {
  orgId: string;
  name: string;
  role: string;
  /** Owner and admin accounts only, from an api that lists businesses: may the site be kept as a new business here? */
  canAddBusiness?: boolean;
  addBusinessReason?: string | null;
  /** Why not. Only "plan" is fixed by buying one. */
  addBusinessCode?: "unavailable" | "store_orders" | "plan" | null;
}

/** One business the site could join, as the api judges it: the same answer the claim enforces. */
export interface ClaimBusiness {
  orgId: string;
  orgName: string;
  businessId: string;
  name: string;
  attach: "allow" | "confirm" | "block";
  attachReason: string | null;
  match: "same" | "unsure" | "different";
  /** Why, as a code this page has words for. `attachReason` is the api's working text and is never shown. */
  reasonCode?: "address_taken" | "view_only" | "different_brand" | "similar_name" | "links_store_differs" | "other" | null;
  sameAddress?: boolean;
  linksStore?: boolean;
}

export interface ClaimCandidates {
  site: ClaimSite;
  /** The signed-in Peakhour account's email (shown alongside the WP admin email
   *  so the user knows which account they're attaching to). */
  signedInEmail: string | null;
  /** Orgs the signed-in user can attach the site to. UI auto-selects when 1. */
  orgs: ClaimOrg[];
  /** Best home first. ★ABSENT from an older api: the page then asks for the account only, as before. */
  businesses?: ClaimBusiness[];
  suggestedBusinessId?: string | null;
  /** What a claim would do with the site's WooCommerce store. */
  store?: "none" | "moved" | "kept";
}

export async function fetchClaimCandidates(
  site: string,
  token: string,
): Promise<ClaimCandidates> {
  return api.request<ClaimCandidates>("/v1/integrations/wordpress/claim/candidates", {
    method: "POST",
    body: JSON.stringify({ site, token }),
  });
}

export async function claimWordpressSite(
  site: string,
  token: string,
  /** Left out only by a person with no account: the api hands them the site's own, as their first. */
  orgId: string | undefined,
  confirmed = false,
): Promise<{ claimed: boolean; orgId: string; businessId?: string }> {
  // `confirmed`: the merchant said it is the same business, after a 409
  // INTEGRATION_NEEDS_CONFIRMATION. It never overrides a brand mismatch.
  return api.request<{ claimed: boolean; orgId: string; businessId?: string }>(
    "/v1/integrations/wordpress/claim",
    { method: "POST", body: JSON.stringify({ site, token, orgId, ...(confirmed ? { confirmed: true } : {}) }) },
  );
}

/** The claim for one business, or for the site as a new business of its own in that account. */
export async function claimWordpressBusiness(
  site: string,
  token: string,
  orgId: string,
  choice: { businessId: string; confirmed?: boolean } | { newBusiness: true },
): Promise<{ claimed: boolean; orgId: string; businessId: string; newBusiness: boolean }> {
  return api.request("/v1/integrations/wordpress/claim", {
    method: "POST",
    body: JSON.stringify({ site, token, orgId, ...choice }),
  });
}
