/**
 * OR: a shopper's order request (change address, cancel, refund) waiting for the merchant, as the api sends it on a WhatsApp thread
 * (`WaThread.orderRequest`) and on a website chat (`StorefrontThread.orderRequest`, OR-X step 3). ★EVERY FIELD MAY BE ABSENT ON AN OLDER API: `readOrderRequest` answers null for anything it cannot
 * draw whole, and then nothing new is drawn. The words (title, detail, button label, confirm sentence) are the api's, shown as sent.
 */

export type OrderRequestKind = "address" | "cancel" | "refund";
export type OrderRequestState = "waiting" | "failed" | "unknown";
export type OrderRequestDecision = "once" | "always" | "decline";
export type OrderRequestChannel = "whatsapp" | "storefront";

export interface OrderRequestView {
  id: string;
  kind: OrderRequestKind;
  /** failed: the store refused or could not be reached, may be tried again. unknown: check the order in Shopify; no Allow. */
  state: OrderRequestState;
  title: string;
  detail: string | null;
  askedAt: string;
  why: string | null;
  orderLabel: string;
  /** The order's id in Commerce > Orders, or null when the api sent none or one that is not an id (an older api, a Shopify gid, "123"): the link is then the plain Orders page. */
  orderId: string | null;
  /** The store the order belongs to (the link opens Orders on it); null from an older api. */
  storeId: string | null;
  approveLabel: string;
  confirm: string;
  can: { approve: boolean; always: boolean; decline: boolean };
  /** Where the shopper asked. Absent from an older api = WhatsApp. */
  channel: OrderRequestChannel;
  /** false only when the api says "Always allow" must not be offered (a website request always waits). Absent = offered as before. */
  canAlways: boolean;
}

const KINDS: readonly string[] = ["address", "cancel", "refund"];
const STATES: readonly string[] = ["waiting", "failed", "unknown"];
const str = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";
const strOrNull = (v: unknown): string | null => (str(v) ? v : null);

/** A request the screen can draw whole, or null (absent, null, or malformed: never half a card). */
export function readOrderRequest(v: unknown): OrderRequestView | null {
  if (!v || typeof v !== "object") return null;
  const r = v as Record<string, unknown>;
  if (typeof r.id !== "string" || !/^[0-9a-f]{24}$/i.test(r.id)) return null;
  if (typeof r.kind !== "string" || !KINDS.includes(r.kind)) return null;
  if (typeof r.state !== "string" || !STATES.includes(r.state)) return null;
  if (!str(r.title) || !str(r.orderLabel) || !str(r.approveLabel) || !str(r.confirm)) return null;
  const can = r.can as Record<string, unknown> | null | undefined;
  return {
    id: r.id,
    kind: r.kind as OrderRequestKind,
    state: r.state as OrderRequestState,
    title: r.title,
    detail: strOrNull(r.detail),
    askedAt: typeof r.askedAt === "string" ? r.askedAt : "",
    why: strOrNull(r.why),
    orderLabel: r.orderLabel,
    orderId: typeof r.orderId === "string" && /^[0-9a-f]{24}$/i.test(r.orderId) ? r.orderId : null,
    storeId: typeof r.storeId === "string" && /^[0-9a-f]{24}$/i.test(r.storeId) ? r.storeId : null,
    approveLabel: r.approveLabel,
    confirm: r.confirm,
    // anything but an explicit true is "no": a button is never offered on a guess
    can: { approve: can?.approve === true, always: can?.always === true, decline: can?.decline === true },
    channel: r.channel === "storefront" ? "storefront" : "whatsapp",
    // only an explicit false hides the button; the api still refuses "always" on a website request
    canAlways: r.canAlways !== false,
  };
}

/** The extra sentence in the "Always allow" confirm. */
export const ALWAYS_ALLOW_NOTE = "Peakhour will change the address on orders that have not shipped, without asking you. You can turn this off in Autonomy settings.";

/** What each button is called ("Allow once" is the api's `approveLabel` for an address; a cancel or a refund names itself). */
export const ALWAYS_LABEL = "Always allow";
export const DECLINE_LABEL = "Decline";

/** Whether a decision opens the confirm dialog first: Always allow, and every cancel or refund (they cannot be undone). */
export function needsConfirm(r: Pick<OrderRequestView, "kind">, d: OrderRequestDecision): boolean {
  return d === "always" || (d === "once" && r.kind !== "address");
}

/** The sentences of the confirm dialog for a decision. */
export function confirmWords(r: OrderRequestView, d: OrderRequestDecision): { title: string; what: string; confirmLabel: string; destructive: boolean } {
  if (d === "always") return { title: `Always allow address changes?`, what: `${r.confirm} ${ALWAYS_ALLOW_NOTE}`, confirmLabel: ALWAYS_LABEL, destructive: false };
  return { title: `${r.approveLabel} for order ${r.orderLabel}?`, what: r.confirm, confirmLabel: r.approveLabel, destructive: r.kind !== "address" };
}

/** Where the request came from, said only for a website chat (a WhatsApp request is the usual one and says nothing extra). */
export function channelLine(r: Pick<OrderRequestView, "channel">): string | null {
  return r.channel === "storefront" ? "Asked in the chat on your website." : null;
}

/** The line a person reads for a request that did not go through. */
export function stateLine(r: OrderRequestView): string | null {
  if (r.state === "waiting") return null;
  return r.why ?? (r.state === "failed" ? "The store did not accept this. You can try again." : "Check this order in Shopify before doing anything else.");
}

/** The buttons for a request: Allow is never offered while its outcome is unknown, and only where the api says the person may. */
export function visibleButtons(r: OrderRequestView): Array<{ decision: OrderRequestDecision; label: string }> {
  const out: Array<{ decision: OrderRequestDecision; label: string }> = [];
  if (r.can.approve && r.state !== "unknown") out.push({ decision: "once", label: r.approveLabel });
  if (r.can.always && r.canAlways && r.kind === "address" && r.state !== "unknown") out.push({ decision: "always", label: ALWAYS_LABEL });
  if (r.can.decline) out.push({ decision: "decline", label: DECLINE_LABEL });
  return out;
}

export interface OrderRequestDecisionResult {
  ok: true;
  message: string;
  orderRequest: OrderRequestView | null;
}
