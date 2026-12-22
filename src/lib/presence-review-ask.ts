/**
 * Presence > Reviews > Ask after delivery: the words and rules the cards draw, kept here because this repo runs vitest WITHOUT JSDOM.
 * The api (`peakhour-api` `/v1/presence/reviews/ask`) is the authority: it checks the role, the channels and the delay, and it does the asking. This only says it in plain words.
 * No network and no channel is named here: a channel's name and its readiness arrive from the api.
 *
 * ★EVERY DELIVERED ORDER IS ASKED, whatever the customer thought. Nothing here reads a rating, a complaint or a ticket, and nothing is offered in return for a review.
 */

export const REVIEW_ASK_QUERY_KEY = ["presence", "reviews", "ask"] as const;

export const ASK_MIN_DAYS = 1;
export const ASK_MAX_DAYS = 14;

export interface AskChannel {
  key: string;
  label: string;
  ready: boolean;
  /** Said to the owner before a channel is chosen ("billed by Meta"). */
  feeNote?: string;
  /** A code for why it cannot send yet. */
  why?: string;
}

export interface ReviewAsk {
  mode: "off" | "on";
  channels: string[];
  delayDays: number;
  setAt: string | null;
  available: AskChannel[];
  capDays: number;
  counts: { days: number; sent: number; followed: number; followDays: number };
  canChoose: boolean;
  canEdit: boolean;
  /** On AND a chosen channel can send now. On with this false means nothing is going out. */
  sending: boolean;
  /** Which chosen channel cannot send, and a code for why (only when On and not sending). */
  notSending?: { label: string; why: string };
}

export interface ReviewAskInput {
  mode: "off" | "on";
  /** Left out, the api keeps what is saved (the Switch off button sends the mode alone). */
  channels?: string[];
  delayDays?: number;
}

/** What each "not ready" code means, in words a shop owner can act on. An unknown code gets the plain fallback. */
const WHY: Record<string, string> = {
  no_sender: "Not ready: no email service is connected for messages to customers yet.",
  no_template: "Not ready: the message is not set up yet.",
  not_connected: "Not ready: connect this channel first.",
  template_not_approved: "Not ready: the message is waiting to be approved.",
  unknown: "We could not check this just now. Try again in a moment.",
};
export const whyNotReady = (code: string | undefined): string => (code && WHY[code]) || "Not ready yet.";

export function dayWord(n: number): string {
  return n === 1 ? "1 day" : `${n} days`;
}

/** The rules, said before anyone switches it on. */
export function askRules(a: Pick<ReviewAsk, "delayDays" | "capDays">): string[] {
  return [
    "Every delivered order is asked, whatever the customer thought. Nobody is left out for a low rating or a complaint.",
    "Only customers who agreed to messages on that channel are asked. Nobody else is messaged.",
    `Sent ${dayWord(a.delayDays)} after delivery, in your working hours. Once per order, and once per customer in ${a.capDays} days.`,
    "Every message carries a way to stop (an unsubscribe link, or a STOP reply). We never offer anything in return for a review.",
  ];
}

export function summaryLine(a: Pick<ReviewAsk, "mode" | "channels" | "delayDays" | "available" | "sending" | "notSending">): string {
  if (a.mode === "off") return "Off. Nobody is asked for a review.";
  // ★ON IS NOT SENDING: never say customers are being asked while the channel cannot send
  if (!a.sending) return sendingWarning(a) ?? "On, but nothing is going out.";
  const names = a.available.filter((c) => a.channels.includes(c.key)).map((c) => c.label);
  return `On. Customers are asked ${dayWord(a.delayDays)} after delivery${names.length ? ` by ${names.join(" or ")}` : ""}.${names.length > 1 ? " Channels are tried in this order; the first one the customer agreed to is used." : ""}`;
}

/** "12 review requests sent, 3 reviews followed within 14 days." Counts only: it does not claim the requests caused them. */
export function countsLine(c: ReviewAsk["counts"]): string {
  if (c.sent === 0) return "No review requests sent yet.";
  return `${c.sent} review ${c.sent === 1 ? "request" : "requests"} sent in the last ${c.days} days. ${c.followed} ${c.followed === 1 ? "review" : "reviews"} followed within ${c.followDays} days.`;
}

/** The warning for a switch that is On but whose channel cannot send, or null when nothing is wrong. Says what is wrong in the shop owner's words; the api names the channel and the code. */
export function sendingWarning(a: Pick<ReviewAsk, "mode" | "sending" | "notSending">): string | null {
  if (a.mode !== "on" || a.sending) return null;
  const n = a.notSending;
  if (!n || !n.label) return "On, but nothing is going out: no channel is chosen.";
  return `On, but nothing is going out: ${n.label} is not ready. ${whyNotReady(n.why)}`;
}

/** Whether a channel can be picked: only a ready one, or one already chosen (so it can be taken off). */
export function channelPickable(c: AskChannel, chosen: readonly string[]): boolean {
  return c.ready || chosen.includes(c.key);
}

/** Whether "Switch on" is allowed right now, and why not. */
export function canSwitchOn(a: Pick<ReviewAsk, "canChoose" | "available">, chosen: readonly string[]): { ok: true } | { ok: false; why: string } {
  if (!a.canChoose) return { ok: false, why: "Only an owner or admin can switch this on." };
  if (chosen.length === 0) return { ok: false, why: "Choose at least one channel." };
  const notReady = a.available.filter((c) => chosen.includes(c.key) && !c.ready);
  if (notReady.length > 0) return { ok: false, why: `${notReady.map((c) => c.label).join(" and ")} ${notReady.length === 1 ? "is" : "are"} not ready yet.` };
  return { ok: true };
}

/** The days box holds what was typed; it is read only when it is saved. A whole number from 1 to 14, else null. */
export function parseDays(raw: string): number | null {
  if (!/^\d{1,2}$/.test(raw.trim())) return null;
  const n = Number(raw);
  return n >= ASK_MIN_DAYS && n <= ASK_MAX_DAYS ? n : null;
}

/** What the chosen channels cost, from what each channel says about itself. Free from Peakhour when none says anything. */
export function feeLine(a: Pick<ReviewAsk, "available">, chosen: readonly string[]): string {
  const notes = a.available.filter((c) => chosen.includes(c.key) && c.feeNote).map((c) => c.feeNote as string);
  return notes.length > 0 ? `Free from Peakhour. ${notes.join(" ")}` : "Free from Peakhour.";
}

/** The chosen channels in the api's own order (the order they are tried in), dropping any the api no longer lists. */
export function orderChannels(available: readonly AskChannel[], chosen: readonly string[]): string[] {
  return available.filter((c) => chosen.includes(c.key)).map((c) => c.key);
}
