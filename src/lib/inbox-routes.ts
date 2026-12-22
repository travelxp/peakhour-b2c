/**
 * Where the old Inbox tabs went (Console redesign, lane L2). `/dashboard/inbox?tab=<lane>` used to be five lanes on one page; each now
 * has a home, and a saved link, an alert email or another page's call to action still lands in the right place.
 */

const LEGACY_TAB_TARGET: Record<string, string> = {
  insights: "/dashboard/inbox/asks",
  questions: "/dashboard/inbox/asks",
  // "Ask your inbox" was retired (the Console's Ask replaces it): an old link lands on the topics
  ask: "/dashboard/inbox/asks",
  leads: "/dashboard/leads",
  // Google reviews are Presence's (one home per job)
  reviews: "/dashboard/presence/reviews",
};

/** The address an old `?tab=` value moves to, or null when the tab is Conversations (or none), which stays here. */
export function legacyInboxTarget(tab: string | string[] | null | undefined): string | null {
  const value = Array.isArray(tab) ? tab[0] : tab;
  return (value && LEGACY_TAB_TARGET[value]) || null;
}

/** The selected conversation's key, from the address: `?item=` (the Console's) or `?thread=` (an alert email's, older links'). */
export function selectedThreadParam(get: (k: string) => string | null): string | null {
  return get("item") ?? get("thread");
}
