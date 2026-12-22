import { ApiError } from "@/lib/api";
import { mintIdempotencyKey } from "@/lib/wa-inbox-reply";
import { money, plainStatus } from "@/lib/inbox-customer";

/**
 * Order actions from an Inbox conversation (lane G1): Cancel order, Refund, Change address, Send a discount code. What each dialog says it will do,
 * how a form becomes the api's body, and which key a retry goes out under, kept apart from the markup so they can be tested without a DOM.
 *
 * WHO SEES WHICH BUTTON IS THE API'S: the panel answer carries `actions` per order (an owner or admin: cancel and refund; an editor and above:
 * change address) and `canSendCode` (an editor and above, store granted discounts). Nothing here decides a role.
 */

export interface OrderActionFlags {
  cancel: boolean;
  refund: boolean;
  address: boolean;
}

export const NO_ACTIONS: OrderActionFlags = { cancel: false, refund: false, address: false };

/** The buttons an order shows, in the order the prototype lists them. Change address · Cancel order · Refund. */
export function orderButtons(actions: OrderActionFlags | undefined): Array<"address" | "cancel" | "refund"> {
  if (!actions) return [];
  const out: Array<"address" | "cancel" | "refund"> = [];
  if (actions.address) out.push("address");
  if (actions.cancel) out.push("cancel");
  if (actions.refund) out.push("refund");
  return out;
}

export const ORDER_BUTTON_LABEL = { address: "Change address", cancel: "Cancel order", refund: "Refund" } as const;
export const SEND_CODE_LABEL = "Send a discount code";
/** Under the buttons: what pressing one does, in the prototype's words. */
export const ACTIONS_NOTE = "Each one asks you to confirm, then writes to Shopify. Cancel and refund need an owner or admin. Free.";

// ── the key ────────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The key the NEXT press goes out under. ★A double click or a retry of a dropped response must carry the SAME key (the api writes once per key). A
 * key is spent, and the next press mints another, only when the api said DEFINITELY that nothing was written: a 4xx refusal, or "could not reach the
 * store" (it read nothing and wrote nothing). ★Everything else keeps its key: no answer at all, a 5xx or a gateway timeout with no code (the write may
 * have happened: the same key then gets its recorded answer), an "outcome unknown" and an "in progress". A new key there could do the thing twice.
 */
export function nextKey(prev: string, error: unknown): string {
  if (!(error instanceof ApiError)) return prev;
  if (error.code === "ORDER_ACTION_OUTCOME_UNKNOWN" || error.code === "ORDER_ACTION_IN_PROGRESS") return prev;
  if (error.code === "STORE_UNAVAILABLE") return mintIdempotencyKey();
  return error.status >= 400 && error.status < 500 ? mintIdempotencyKey() : prev;
}

/** The api could not tell whether the write happened. ★The dialog then stops offering the button: the person checks the order in Shopify first, and a second press (or another amount) could do it twice. */
export function isUnknownOutcome(error: unknown): boolean {
  return error instanceof ApiError && error.code === "ORDER_ACTION_OUTCOME_UNKNOWN";
}

/** The api's own sentence for a refusal (it names the fix), else one with a next step. */
export function orderActionError(e: unknown, whatFailed: string): string {
  if (e instanceof ApiError && e.message && e.status >= 400 && e.status < 500) return e.message;
  if (e instanceof ApiError && e.code === "ORDER_ACTION_OUTCOME_UNKNOWN" && e.message) return e.message;
  return `${whatFailed} didn’t work just now. Check the order in Shopify before trying again.`;
}

// ── what each dialog says will happen ─────────────────────────────────────────────────────────────────────────────

export interface DialogOrder {
  name: string;
  financialStatus?: string;
  total?: { amount: string; currency: string };
}

const PAID = new Set(["PAID", "PARTIALLY_PAID", "PARTIALLY_REFUNDED"]);
/** Is there money still to give back, so a cancel refunds the original payment? (The api decides the same from Shopify's own status.) */
export function orderWasPaid(o: DialogOrder): boolean {
  return PAID.has((o.financialStatus ?? "").toUpperCase());
}

/** What happens to the customer's money on a cancel, by what Shopify says the payment is. An unknown status is worded neutrally, never as "nothing to refund". */
function moneyLine(o: DialogOrder): string {
  if (orderWasPaid(o)) return `The money is refunded to the original payment method${o.total ? ` (${money(o.total)})` : ""}.`;
  switch ((o.financialStatus ?? "").toUpperCase()) {
    case "AUTHORIZED":
      return "The payment is only on hold, so Shopify releases the hold. Nothing is charged to the customer.";
    case "REFUNDED":
      return "There is no money left to refund on this order.";
    case "PENDING":
    case "EXPIRED":
    case "VOIDED":
      return "No payment has been taken on this order, so there is nothing to refund.";
    default:
      return "Shopify decides what happens to any payment on this order.";
  }
}

/** The one sentence about the cancel email, shared by the Inbox cancel and the Orders page's: Shopify emails the customer when ticked, nobody is told when not. */
export function cancelNotifyLine(notify: boolean): string {
  return notify ? "Shopify emails the customer that the order was cancelled." : "The customer is not emailed. Tell them in this chat.";
}

export function cancelDialog(o: DialogOrder, notify: boolean): { title: string; lines: string[]; confirm: string; keep: string } {
  const lines = ["Shopify cancels the order and puts its items back in stock."];
  lines.push(moneyLine(o));
  lines.push(cancelNotifyLine(notify));
  lines.push("This can’t be undone.");
  return { title: `Cancel order ${o.name}?`, lines, confirm: "Cancel order", keep: "Keep the order" };
}

export const NOTIFY_CANCEL_LABEL = "Email the customer that it was cancelled";
export const NOTIFY_REFUND_LABEL = "Email the customer about the refund";

export type RefundChoice = { mode: "full" } | { mode: "lines"; lines: Array<{ lineItemId: string; quantity: number }> } | { mode: "amount"; amount: string };

export interface RefundLine {
  id: string;
  name: string;
  quantity: number;
  refundable: number;
  unitPrice: string | null;
}

/** "250" and "250.5" as the api's amount string ("250.00", "250.50"), or null when it is not an amount of at most two decimals. */
export function amountString(raw: string): string | null {
  // ★A COMMA IS A THOUSANDS SEPARATOR ONLY IN ITS PLACE ("1,250.50"). "12,5" is NOT 125: it is refused, never read as a different number.
  const trimmed = raw.trim();
  const t = /^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(trimmed) ? trimmed.replace(/,/g, "") : trimmed;
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(t)) return null;
  const n = Number(t);
  if (!(n > 0)) return null;
  return n.toFixed(2);
}

/** The refund the form describes, or why it does not describe one yet. */
export function refundRequest(form: { mode: "full" | "lines" | "amount"; amount: string; qty: Record<string, number> }): { ok: true; request: RefundChoice } | { ok: false; reason: string } {
  if (form.mode === "full") return { ok: true, request: { mode: "full" } };
  if (form.mode === "amount") {
    const amount = amountString(form.amount);
    return amount ? { ok: true, request: { mode: "amount", amount } } : { ok: false, reason: "Enter an amount more than 0, with at most two decimals." };
  }
  const lines = Object.entries(form.qty)
    .filter(([, q]) => Number.isInteger(q) && q > 0)
    .map(([lineItemId, quantity]) => ({ lineItemId, quantity }));
  return lines.length ? { ok: true, request: { mode: "lines", lines } } : { ok: false, reason: "Choose at least one item to refund." };
}

/** The sentence the Refund button's dialog states before the person confirms: exactly what Shopify will be asked to refund. */
export function refundSentence(order: DialogOrder, plan: { amount: string; currency: string; maximum: string } | null, mode: RefundChoice["mode"]): string {
  if (!plan) return "Choose what to refund.";
  const what = mode === "full" ? "the whole of" : mode === "lines" ? "the chosen items of" : "part of";
  return `You will refund ${money({ amount: plan.amount, currency: plan.currency })}, ${what} order ${order.name}, to the original payment method. Up to ${money({ amount: plan.maximum, currency: plan.currency })} can still be refunded.`;
}

export function refundTitle(o: DialogOrder): string {
  return `Refund order ${o.name}`;
}
export const REFUND_NOTE = `Stock is not put back on the shelf by a refund. Cancel the order instead if it has not shipped.`;

// ── the address ────────────────────────────────────────────────────────────────────────────────────────────────────

export interface AddressForm {
  firstName: string;
  lastName: string;
  address1: string;
  address2: string;
  city: string;
  provinceCode: string;
  zip: string;
  countryCode: string;
  phone: string;
}
export const EMPTY_ADDRESS: AddressForm = { firstName: "", lastName: "", address1: "", address2: "", city: "", provinceCode: "", zip: "", countryCode: "", phone: "" };

/** The api's body for the form, or the first thing missing, in words. Empty optional fields are left out (Shopify clears them, which is the point of a replace). */
export function addressBody(f: AddressForm): { ok: true; address: Record<string, string> } | { ok: false; reason: string } {
  const t = (v: string) => v.trim();
  if (!t(f.firstName)) return { ok: false, reason: "Enter the name the parcel is for." };
  if (!t(f.address1)) return { ok: false, reason: "Enter the street address." };
  if (!t(f.city)) return { ok: false, reason: "Enter the city." };
  if (!t(f.zip)) return { ok: false, reason: "Enter the postal code." };
  if (!/^[A-Za-z]{2}$/.test(t(f.countryCode))) return { ok: false, reason: "Enter the country as two letters, like IN or GB." };
  if (t(f.provinceCode) && !/^[A-Za-z0-9-]{1,10}$/.test(t(f.provinceCode))) return { ok: false, reason: "Enter the state or region code, like MH." };
  if (t(f.phone) && !/^[+\d\s().-]{5,30}$/.test(t(f.phone))) return { ok: false, reason: "Enter a phone number with digits only." };
  const out: Record<string, string> = { firstName: t(f.firstName), address1: t(f.address1), city: t(f.city), zip: t(f.zip), countryCode: t(f.countryCode).toUpperCase() };
  for (const k of ["lastName", "address2", "provinceCode", "phone"] as const) if (t(f[k])) out[k] = t(f[k]);
  return { ok: true, address: out };
}

export function addressDialog(o: DialogOrder): { title: string; lines: string[]; confirm: string } {
  return {
    title: `Change the address of order ${o.name}`,
    lines: [
      "Shopify replaces the whole shipping address on this order with what you type here.",
      "Peakhour doesn’t read the current address, so type the full address the parcel should go to.",
    ],
    confirm: "Change address",
  };
}

// ── the code ───────────────────────────────────────────────────────────────────────────────────────────────────────

export const CODE_DAYS_DEFAULT = 7;
export const CODE_PERCENT_MAX = 90;

export interface CodeForm {
  kind: "percent" | "amount";
  value: string;
  days: string;
}
export const DEFAULT_CODE_FORM: CodeForm = { kind: "percent", value: "10", days: String(CODE_DAYS_DEFAULT) };

export function codeBody(f: CodeForm): { ok: true; body: { kind: "percent" | "amount"; value: number; days: number } } | { ok: false; reason: string } {
  const days = Number(f.days);
  if (!Number.isInteger(days) || days < 1 || days > 90) return { ok: false, reason: "Choose how long it lasts, from 1 to 90 days." };
  if (f.kind === "percent") {
    const v = Number(f.value);
    if (!Number.isInteger(v) || v < 1 || v > CODE_PERCENT_MAX) return { ok: false, reason: `Enter a whole percentage from 1 to ${CODE_PERCENT_MAX}.` };
    return { ok: true, body: { kind: "percent", value: v, days } };
  }
  const a = amountString(f.value);
  return a ? { ok: true, body: { kind: "amount", value: Number(a), days } } : { ok: false, reason: "Enter an amount more than 0, with at most two decimals." };
}

export function codeDialog(form: CodeForm): { title: string; lines: string[]; confirm: string } {
  const days = Number(form.days);
  return {
    title: SEND_CODE_LABEL,
    lines: [
      `Makes a one-use ${form.kind === "percent" ? `${form.value || "…"}% off` : "amount-off"} code in your Shopify store that only this customer can use, lasting ${Number.isInteger(days) && days > 0 ? `${days} day${days === 1 ? "" : "s"}` : "…"}.`,
      "The code goes into your reply box. Nothing is sent until you send it.",
    ],
    confirm: "Make the code",
  };
}

/** Added after what is already in the reply box, on its own paragraph. ★Never replaces a draft the person is writing. */
export function appendToDraft(current: string, add: string): string {
  const cur = current.trimEnd();
  return cur ? `${cur}\n\n${add}` : add;
}

/** What the person is told once the code is in the box. Outside the 24-hour window the box offers templates, and the draft waits. */
export function codeAddedToast(windowOpen: boolean): string {
  return windowOpen ? "Code added to your reply box. Edit it, then send." : "Code made, and kept in your reply box. This chat is outside the 24-hour window, so you can only send an approved template.";
}

/** The code finished after the person had opened another conversation: it is in the reply box of the one it was made for. */
export const CODE_ADDED_ELSEWHERE = "Code made. It is in the reply box of the conversation you made it for.";

/** The sentence under a finished order action. */
export function doneToast(kind: "cancel" | "refund" | "address", r: { pending?: boolean; amount?: string; currency?: string; orderName?: string }): string {
  if (kind === "cancel") return r.pending ? `Shopify is cancelling order ${r.orderName ?? ""}. It can take a minute to show.`.replace("  ", " ") : `Cancelled order ${r.orderName ?? ""}.`.replace("  ", " ");
  if (kind === "refund") return r.amount ? `Refunded ${money({ amount: r.amount, currency: r.currency ?? "" })}.` : "Refunded.";
  return `Changed the address of order ${r.orderName ?? ""}.`.replace("  ", " ");
}

export { plainStatus };
