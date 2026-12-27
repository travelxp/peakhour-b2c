import { api } from "@/lib/api";

/**
 * A WordPress site that moved to a new address (peakhour-api wp-move). The plugin asks and shows a code; a signed-in owner
 * or admin types it here, sees both addresses and confirms. Cookie-authed; the session's account and business decide.
 */

/** A request as a refusal names it, once the right code was typed. */
export interface MoveRequest {
  requestId: string;
  from: string;
  to: string;
  back: boolean;
  /** A move back: when the move it undoes happened. */
  movedAt?: string;
  timeZone?: string;
}

export interface MoveView extends MoveRequest {
  /** "unchecked": the old address gave no clear answer. Null for a move back. */
  check: "gone" | "unchecked" | null;
  businessName: string | null;
  /** The business also sells on Shopify. */
  shopify?: boolean;
  /** The site's WooCommerce store moves with it. */
  store?: boolean;
  /** Set once a move is made: that store needs no new key. */
  storeReady?: boolean;
}

const post = <T>(path: string, body: unknown) => api.request<T>(`/v1/integrations/wordpress/move/${path}`, { method: "POST", body: JSON.stringify(body) });

export const lookupWordpressMove = (code: string) => post<MoveView>("lookup", { code });
/** The move was made: by this press, or already (another tab, a colleague, an answer that was lost). */
export interface MoveMade {
  moved: true;
  back: boolean;
  from: string;
  to: string;
  moveBackUntil?: string;
  /** The site's WooCommerce store moved with it. */
  store?: boolean;
  /** That store needs no new key: a move back put the old one back. */
  storeReady?: boolean;
}

export const approveWordpressMove = (body: { requestId: string; code: string; to: string; confirmUnchecked?: boolean }) => post<MoveMade>("approve", body);
/** `to`: the address the page showed, so a cancel that arrives after the move is told it was made. */
export const rejectWordpressMove = (body: { requestId: string; code: string; to: string }) => post<{ cancelled: true } | MoveMade>("reject", body);
