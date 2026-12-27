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
}

const post = <T>(path: string, body: unknown) => api.request<T>(`/v1/integrations/wordpress/move/${path}`, { method: "POST", body: JSON.stringify(body) });

export const lookupWordpressMove = (code: string) => post<MoveView>("lookup", { code });
export const approveWordpressMove = (body: { requestId: string; code: string; to: string; confirmUnchecked?: boolean }) => post<{ moved: true; back: boolean; from: string; to: string; moveBackUntil?: string }>("approve", body);
export const rejectWordpressMove = (body: { requestId: string; code: string }) => post<{ cancelled: true }>("reject", body);
