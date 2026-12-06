/**
 * What an Ask action card may run. The card's `kind`, route and method come from a tool output, which is model-adjacent data, so the client
 * runs a card only when its kind is listed here AND its method and route match that kind's entry. Anything else draws read-only, with no
 * Confirm. The button's words are the verb below, never the model's title. An area lane adds a card by adding one line.
 */
export interface AskCardAction {
  method: "POST" | "PUT" | "PATCH" | "DELETE";
  pattern: RegExp;
  verb: string;
  /** When set, the card's request body must pass too: the status routes also START spend, so a pause card whose body says anything else runs nothing. */
  body?: (body: unknown, route: string) => boolean;
}

const ID = "[A-Za-z0-9_-]{1,64}";

export const ASK_CARD_ACTIONS: Record<string, AskCardAction> = {
  approve_listing_change: { method: "POST", pattern: new RegExp(`^/v1/presence/changes/${ID}/approve$`), verb: "Approve change" },
  reject_listing_change: { method: "POST", pattern: new RegExp(`^/v1/presence/changes/${ID}/reject$`), verb: "Discard change" },
  approve_decision: { method: "POST", pattern: new RegExp(`^/v1/growth/v2/decisions/${ID}/approve$`), verb: "Approve decision" },
  // K4: anyone may pause. Meta and Google take {status:"PAUSED"}, LinkedIn's managed route {status:"paused"}; X needs an account id, so it has no card.
  pause_campaign: {
    method: "PATCH",
    pattern: new RegExp(`^/v1/(?:(?:meta-ads|google-ads)/campaigns|linkedin-ads/managed-campaigns)/${ID}/status$`),
    verb: "Pause campaign",
    body: (b, route) => !!b && typeof b === "object" && !Array.isArray(b) && Object.keys(b).length === 1 && (b as { status?: unknown }).status === (route.startsWith("/v1/linkedin-ads/") ? "paused" : "PAUSED"),
  },
};

/** A route must be a plain path: no encoding, query, fragment, backslash or dot segments, so a pattern cannot be walked around. */
export function isPlainRoute(route: string): boolean {
  return !/[%?#\\]/.test(route) && !route.includes("..") && !/[\s\u0000-\u001f]/.test(route);
}

/** The allowlist entry a card may run under, or null when it must draw read-only. */
export function cardActionFor(kind: string, method: string, route: string, body?: unknown): AskCardAction | null {
  if (!Object.prototype.hasOwnProperty.call(ASK_CARD_ACTIONS, kind)) return null;
  const entry = ASK_CARD_ACTIONS[kind];
  if (entry.method !== method.toUpperCase() || !isPlainRoute(route) || !entry.pattern.test(route)) return null;
  if (entry.body && !entry.body(body, route)) return null;
  return entry;
}
