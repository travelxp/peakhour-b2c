type Params = Record<string, string | string[] | undefined>;

/** `to` with the incoming query string carried over (repeated keys kept), so a deep link keeps its `?channel=`, `?adAccount=` and so on. Pure, for tests. */
export function withQuery(to: string, params: Params | undefined, drop: readonly string[] = []): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params ?? {})) {
    if (drop.includes(k) || v === undefined) continue;
    for (const x of Array.isArray(v) ? v : [v]) q.append(k, x);
  }
  const s = q.toString();
  if (!s) return to;
  return `${to}${to.includes("?") ? "&" : "?"}${s}`;
}

/** Per-channel switches of the old ads panels. Campaigns has no channel panel to point them at, so they are dropped. */
const OLD_ADS_PANEL_PARAMS = ["channel", "account", "adAccount", "customer", "new"] as const;

/**
 * Where an old `/dashboard/ads` link lands: `?new=1` was the New campaign button, so it opens New campaign (keeping its `?channel=`); anything else opens Campaigns.
 * Every other query (connect results such as `integration=connected`) is kept.
 */
export function oldAdsTarget(campaignsRoute: string, params: Params | undefined): string {
  const wantsNew = [params?.new].flat().includes("1");
  // New campaign takes `?channel=` (the channel the old button was on), so it is kept there and dropped everywhere else.
  const drop = wantsNew ? OLD_ADS_PANEL_PARAMS.filter((p) => p !== "channel") : OLD_ADS_PANEL_PARAMS;
  return withQuery(wantsNew ? `${campaignsRoute}/new` : campaignsRoute, params, drop);
}
