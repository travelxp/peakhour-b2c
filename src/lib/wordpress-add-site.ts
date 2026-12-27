/**
 * "Add your WordPress site" (L-5): the address, and what this browser remembers between the Console tab and the claim page.
 *
 * ★TYPING AN ADDRESS LINKS NOTHING. The remembered choice only PRESELECTS a business on the claim page, among those the api lists for whoever is
 *  signed in; the person still presses Connect there, after the site has proved the link. It is ignored when the signed-in person or account is not
 *  the one that made it, when the site is another, or after 7 days.
 */
export const ADD_SITE_KEY = "wordpress:add-site";
const KEPT_MS = 7 * 86_400_000;

type StorageLike = Pick<Storage, "getItem" | "setItem">;

export interface AddSiteChoice {
  userId: string;
  orgId: string;
  businessId: string;
  /** `siteKey` of the address typed. */
  site: string;
  at: number;
}

/** The browser's localStorage (the claim page opens in another tab), or null when there is none. */
export function localStore(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** One site's name for comparing: host without `www.`, and its folder. "" when it is no address. */
export function siteKey(address: string): string {
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(address) ? address : `https://${address}`);
    return `${u.hostname.toLowerCase().replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "")}`;
  } catch {
    return "";
  }
}

export function rememberAddSite(storage: StorageLike | null, choice: AddSiteChoice): void {
  try {
    storage?.setItem(ADD_SITE_KEY, JSON.stringify(choice));
  } catch {
    /* storage blocked: the claim page then suggests as it always does */
  }
}

/** The business this person chose for this site in this account, or "". */
export function chosenBusiness(storage: StorageLike | null, now: { userId: string; orgId: string; siteUrl: string; at: number }): string {
  try {
    const c = JSON.parse(storage?.getItem(ADD_SITE_KEY) ?? "null") as Partial<AddSiteChoice> | null;
    if (!c || !now.userId || c.userId !== now.userId || !now.orgId || c.orgId !== now.orgId) return "";
    if (typeof c.at !== "number" || c.at > now.at || now.at - c.at > KEPT_MS) return "";
    return c.site && c.site === siteKey(now.siteUrl) && typeof c.businessId === "string" ? c.businessId : "";
  } catch {
    return "";
  }
}

/** The plugin's own entry on the site's "Add plugins" screen. */
export function pluginInstallUrl(address: string): string {
  return `${address.replace(/\/+$/, "")}/wp-admin/plugin-install.php?s=peakhour&tab=search&type=term`;
}
