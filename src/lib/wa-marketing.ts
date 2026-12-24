import { numberFormatter } from "./number-format";
/**
 * WhatsApp cart recovery and broadcasts: shapes and words (lane I3d).
 *
 * The api answers (`/v1/commerce/wa-marketing/*`) are the same ones the Shopify admin app reads, so a figure here is the figure
 * there. This file holds only what is worth testing on its own: the sentences, the audience labels, and the arithmetic of a
 * results row.
 */

import { dayInZone } from "@/lib/orders-window";

import { formatInBusinessZone } from "@/lib/zoned-format";
import type { CartStatusExtras } from "@/lib/carts-ac";
/** "unknown": the api could not read WhatsApp or the template (AC contract 2026-12-23); the page says it could not check, never "not connected". */
export type Ready = "ready" | "no_whatsapp" | "template_not_approved" | "no_template" | "unknown";

export interface WaSettings {
  cartRecovery: {
    enabled: boolean;
    delayMinutes: number;
    secondReminder: boolean;
    /** The hours a cart reminder may go out, on the shopper's clock, else the store's (api `cart-hours.ts`, owner 2026-12-24) (default 9 to 21: "no messages 9 pm to 9 am"). */
    sendWindow?: { startHour: number; endHour: number } | null;
    /** The store's own offer carried in the second reminder, or null. */
    secondOfferCampaignId?: string | null;
    /** When reminders were last switched on (ISO), or null. */
    enabledAt?: string | null;
  };
  broadcasts: { enabled: boolean };
  /** AC-BUTTON: the "Get my cart on WhatsApp" button. Only written (PATCH); read it from `recovery.cartButton`. */
  cartButton?: { enabled: boolean };
  frequencyCap: { max: number; perDays: number };
}

export interface WaOverview {
  supported: boolean;
  stopped: boolean;
  settings: WaSettings;
  recovery: {
    ready: Ready;
    counts: { watching: number; reminded: number; recovered: number };
    recoveredRevenue: Array<{ currency: string; minor: number }>;
    windowDays: number;
  } & CartStatusExtras;
  ratesAsOf: string;
  /** The store's own currency (orders are in it), or null. */
  currency: string | null;
}

export type AudienceKind = "all_opted_in" | "purchased_recent" | "bought_product" | "cod_buyers" | "never_purchased" | "lapsed_buyers" | "not_bought_product" | "bought_collection";

export interface Audience {
  kind: AudienceKind;
  days?: number;
  sourceProductId?: string;
  collectionId?: string;
}

export interface WaTemplate {
  name: string;
  language: string;
  body: string;
  slots: number;
}

export interface Preview {
  audienceSize: number;
  /** Shoppers in this group who said no to offers and are left out. An older api does not send it: the page then says nothing about it rather than "0". */
  leftOut?: number | null;
  /** The group was refused for its size (the api's flag; never read from the wording of `problems`). */
  tooLarge?: boolean;
  estimate: { currency: string; perMessageMinor: number; totalMinor: number } | null;
  estimateLine: string;
  message: string;
  problems: string[];
}

export interface BroadcastCounts {
  queued: number;
  sent: number;
  delivered: number;
  read: number;
  replied: number;
  failed: number;
  skipped: number;
  attributedOrders: number;
  attributedMinor: number;
  /** Recipients whose marketing consent turned opted out within 7 days after the send (read from the consent ledger by the api). */
  optedOut?: number | null;
}

export interface Broadcast {
  id: string;
  name: string;
  templateName: string;
  message: string;
  audience: Audience;
  audienceSize: number;
  estimate: { currency: string; totalMinor: number } | null;
  /** Meta fee so far: delivered messages x the per-message rate the preview used. An estimate; null when the currency has no rate. */
  feeEstimate?: { currency: string; minor: number; billable: number } | null;
  status: "scheduled" | "sending" | "sent" | "cancelled";
  scheduledFor: string;
  startedAt: string | null;
  finishedAt: string | null;
  counts: BroadcastCounts;
  canCancel: boolean;
}

export const AUDIENCE_OPTIONS: ReadonlyArray<{ kind: AudienceKind; label: string; help: string }> = [
  { kind: "all_opted_in", label: "Everyone who agreed", help: "Every shopper who has messaged your store on WhatsApp and agreed to receive offers." },
  { kind: "purchased_recent", label: "Bought in the last N days", help: "Opted-in shoppers with a paid order in the last number of days you choose." },
  { kind: "bought_product", label: "Bought a product", help: "Opted-in shoppers with a paid order that included the product you choose." },
  { kind: "cod_buyers", label: "Paid cash on delivery", help: "Opted-in shoppers with a cash on delivery order that was not cancelled." },
  { kind: "never_purchased", label: "Never bought", help: "Opted-in shoppers with no order at all." },
  { kind: "lapsed_buyers", label: "Bought before, not in N days", help: "Opted-in shoppers who bought before but not in the last number of days you choose. Good for a win-back message." },
  { kind: "not_bought_product", label: "Never bought a product", help: "Opted-in shoppers who have bought from you but never the product you choose." },
  { kind: "bought_collection", label: "Bought from a collection", help: "Opted-in shoppers with a paid order that included a product from the collection (or category) you choose." },
];

/** The chip's words: the days the merchant chose replace N ("Bought in the last 180 days"). */
export function audienceChipLabel(o: { kind: AudienceKind; label: string }, chosen: number | string): string {
  const n = String(chosen).trim();
  const days = /^\d+$/.test(n) ? Number(n) : NaN;
  if (!(days >= 1 && days <= 365)) return o.label;
  return o.kind === "purchased_recent" ? `Bought in the last ${days} days` : o.kind === "lapsed_buyers" ? `Bought before, not in ${days} days` : o.kind === "not_bought_product" ? `Bought in the last ${days} days, never a product` : o.label;
}

/** The left-out line for a preview: nothing when the group was refused for its size (the figure would describe a group that is not being sent to). */
export function previewLeftOutLine(p: Pick<Preview, "leftOut" | "tooLarge">): string {
  return p.tooLarge ? "" : leftOutLine(p.leftOut);
}

/** "86 shoppers who said no to offers are left out." Nothing when the api did not say (an older api), never a made-up 0. */
export function leftOutLine(n: number | null | undefined): string {
  if (typeof n !== "number" || n <= 0) return "";
  return `${n} ${n === 1 ? "shopper who said no to offers is" : "shoppers who said no to offers are"} left out.`;
}

/** Under the audience chips: who is in every group, whichever chip is chosen. */
export const AUDIENCE_CONSENT_LINE = "Only shoppers who agreed to hear about offers on WhatsApp are included. Anyone who replies STOP is left out.";

/**
 * The Meta fee for a promo, always an estimate (the column says so): "about ₹6.32 so far" from the delivered messages (`feeEstimate`); an older api answers only with the whole-audience `estimate`, shown as
 * "about ₹7.90 for the whole audience" until it deploys. "?" when the store's currency has no rate.
 */
export function feeCell(b: Pick<Broadcast, "feeEstimate" | "estimate">, format: (minor: number, currency: string) => string): string {
  if (b.feeEstimate) return `about ${format(b.feeEstimate.minor, b.feeEstimate.currency)} so far`;
  if (b.estimate) return `about ${format(b.estimate.totalMinor, b.estimate.currency)} for the whole audience`;
  return "?";
}

/** A count an older api does not send is a dash, never a false 0. */
export function countOrDash(n: number | null | undefined, format: (n: number) => string = String): string {
  return typeof n === "number" ? format(n) : "—";
}

export function audienceSentence(a: Audience, productTitle?: string, collectionTitle?: string): string {
  switch (a.kind) {
    case "all_opted_in":
      return "Everyone who agreed";
    case "purchased_recent":
      return `Bought in the last ${a.days ?? 0} days`;
    case "bought_product":
      return `Bought ${productTitle ?? "a product you chose"}`;
    case "cod_buyers":
      return "Paid cash on delivery";
    case "never_purchased":
      return "Never bought";
    case "lapsed_buyers":
      return `Bought before, not in the last ${a.days ?? 0} days`;
    case "not_bought_product":
      return a.days ? `Bought in the last ${a.days} days, never ${productTitle ?? "the product you chose"}` : `Bought before, never ${productTitle ?? "the product you chose"}`;
    case "bought_collection":
      return `Bought from ${collectionTitle ?? "a collection you chose"}`;
  }
}

export const STATUS_LABEL: Record<Broadcast["status"], string> = {
  scheduled: "Scheduled",
  sending: "Sending",
  sent: "Sent",
  cancelled: "Cancelled",
};

export function readinessCopy(ready: Ready, stopped: boolean): { tone: "info" | "warning"; heading: string; body: string; /** The read failed: the banner offers Try again. */ retry?: boolean } | null {
  if (stopped) return { tone: "warning", heading: "Your emergency stop is on", body: "Nothing is sent while it is on. Turn it off in Autopilot when you want messages to go out again." };
  switch (ready) {
    case "ready":
      return null;
    case "unknown":
      // ★ a failed read of WhatsApp is its own state (review 2026-12-23): never "not connected", and nothing is sent while it is unread
      return { tone: "warning", heading: "We couldn't check WhatsApp", body: "Nothing was changed. Try again in a moment.", retry: true };
    case "no_whatsapp":
      return { tone: "warning", heading: "Connect WhatsApp first", body: "Messages are sent from your own WhatsApp Business number. Connect it, then come back here." };
    case "template_not_approved":
      return {
        tone: "info",
        heading: "Waiting for Meta to approve the reminder message",
        body: "Meta has to approve the reminder message on your WhatsApp account before anything is sent. Until then nothing goes out, even if you switch this on. Meta decides how long that takes, often a day or more.",
      };
    case "no_template":
      return { tone: "info", heading: "Cart reminders are not available for your store yet", body: "Peakhour has not set up the reminder message yet. Nothing is sent until it is. Nothing for you to do." };
  }
}

export const FEES_NOTE = "Meta bills its WhatsApp fees to you directly. Peakhour adds no markup.";
export const CART_INTRO =
  "When a shopper who opted in to WhatsApp leaves items in their cart, Peakhour sends one reminder with a link back to it. Shoppers who have not opted in are never messaged, and anyone can reply STOP at any time.";
export const BROADCAST_INTRO =
  "Send an offer to shoppers who opted in on WhatsApp, using a marketing message Meta has already approved on your account. You see how many people it reaches and an estimate of Meta's cost before anything is sent.";
export const NOT_UNDOABLE = "Once a promo starts sending it cannot be cancelled or undone.";

/** The confirmation dialog's body: exactly what is about to happen, in numbers the merchant just saw. */
export function confirmSentence(size: number, estimateLine: string, scheduledFor: Date | null, formatWhen?: (d: Date) => string): string {
  const when = scheduledFor ? `at ${formatWhen ? formatWhen(scheduledFor) : formatInBusinessZone(scheduledFor, undefined, { dateStyle: "medium", timeStyle: "short" })}` : "now";
  const who = `${size} ${size === 1 ? "shopper" : "shoppers"}`;
  return `This will send a WhatsApp message to ${who}, starting ${when}. ${estimateLine} ${NOT_UNDOABLE}`;
}

const pct = (n: number, of: number) => (of <= 0 ? "0%" : `${Math.round((n / of) * 100)}%`);

/** A results row as the merchant reads it: each figure beside the share of messages sent. */
export function resultsLine(c: BroadcastCounts, format: (n: number) => string = String): Array<{ label: string; value: string }> {
  return [
    { label: "Sent", value: format(c.sent) },
    { label: "Delivered", value: `${format(c.delivered)} (${pct(c.delivered, c.sent)})` },
    { label: "Read", value: `${format(c.read)} (${pct(c.read, c.sent)})` },
    { label: "Replied", value: `${format(c.replied)} (${pct(c.replied, c.sent)})` },
    { label: "Opted out", value: countOrDash(c.optedOut, format) },
    { label: "Orders within 7 days", value: format(c.attributedOrders) },
  ];
}

/** Why some of the audience was not sent to, in words. Empty when everyone was. */
export function notSentLine(c: BroadcastCounts): string {
  const parts: string[] = [];
  if (c.skipped > 0) parts.push(`${c.skipped} skipped (they opted out since, hit your message limit, or were removed)`);
  if (c.failed > 0) parts.push(`${c.failed} could not be sent`);
  if (c.queued > 0) parts.push(`${c.queued} still waiting`);
  return parts.join("; ");
}

/**
 * Minor units as money in the currency's own precision (1,499.00 / 1,500 for a currency with no decimals).
 * Pass `formatNumber` from `useLocale()` so grouping follows the merchant's Settings; with none, the browser's own locale is used.
 */
export function moneyMinor(minor: number, currency: string, formatNumber?: (n: number, o?: Intl.NumberFormatOptions) => string): string {
  try {
    const opts: Intl.NumberFormatOptions = { style: "currency", currency };
    const f = numberFormatter(opts);
    const digits = f.resolvedOptions().maximumFractionDigits ?? 2;
    return formatNumber ? formatNumber(minor / 10 ** digits, opts) : f.format(minor / 10 ** digits);
  } catch {
    return `${minor} ${currency} (minor units)`;
  }
}

export interface WinBackForm {
  enabled: boolean;
  delayMinutes: number;
  secondReminder: boolean;
  max: string;
  perDays: string;
  /** The first and last hour a reminder may go out (the quiet hours are the rest of the day), or null while no quiet hours are set and the merchant has not chosen any (nothing is sent for them). */
  hours: { startHour: number; endHour: number } | null;
  /** The offer in the second reminder: an offer id, or "" for none. */
  offerId: string;
}

/**
 * The Win back form as a PATCH body holding ONLY what the merchant changed, or the sentence saying what to fix.
 * Unchanged fields are left out so a field edited meanwhile in another tab or the Shopify app is not overwritten.
 */
/** The quiet hours as saved, or null when none were ever set (a store that had reminders on before quiet hours: they go out at any hour) or an older api sent none. */
export const cartHoursOf = (c: Pick<WaSettings["cartRecovery"], "sendWindow">): { startHour: number; endHour: number } | null => (c.sendWindow && typeof c.sendWindow.startHour === "number" && typeof c.sendWindow.endHour === "number" ? { startHour: c.sendWindow.startHour, endHour: c.sendWindow.endHour } : null);

/** The hours offered when the merchant sets quiet hours for the first time: the drawn "No messages 9 pm – 9 am". */
export const DEFAULT_CART_HOURS = { startHour: 9, endHour: 21 } as const;

export function winBackPatch(current: WaSettings, form: WinBackForm): { ok: true; patch: Partial<WaSettings> } | { ok: false; error: string } {
  const max = Number(form.max);
  const perDays = Number(form.perDays);
  if (!Number.isInteger(max) || max < 1 || max > 10) return { ok: false, error: "Send each shopper between 1 and 10 messages in the period. Nothing was changed." };
  if (!Number.isInteger(perDays) || perDays < 1 || perDays > 30) return { ok: false, error: "The period must be between 1 and 30 days. Nothing was changed." };
  const c = current.cartRecovery;
  const f = current.frequencyCap;
  const cartRecovery: Partial<WaSettings["cartRecovery"]> = {};
  if (form.enabled !== c.enabled) cartRecovery.enabled = form.enabled;
  if (form.delayMinutes !== c.delayMinutes) cartRecovery.delayMinutes = form.delayMinutes;
  if (form.secondReminder !== c.secondReminder) cartRecovery.secondReminder = form.secondReminder;
  // hours taken off (they were set, and are now none): the key is removed and reminders go out at any hour
  if (form.hours === null && cartHoursOf(c) !== null) cartRecovery.sendWindow = null;
  if (form.hours) {
    if (form.hours.endHour - form.hours.startHour < 2) return { ok: false, error: "Keep at least 2 hours open for cart reminders. Nothing was changed." };
    const saved = cartHoursOf(c);
    if (!saved || form.hours.startHour !== saved.startHour || form.hours.endHour !== saved.endHour) cartRecovery.sendWindow = { startHour: form.hours.startHour, endHour: form.hours.endHour };
  }
  if (form.offerId !== (c.secondOfferCampaignId ?? "")) cartRecovery.secondOfferCampaignId = form.offerId === "" ? null : form.offerId;
  const frequencyCap: Partial<WaSettings["frequencyCap"]> = {};
  if (max !== f.max) frequencyCap.max = max;
  if (perDays !== f.perDays) frequencyCap.perDays = perDays;
  const patch: Record<string, object> = {};
  if (Object.keys(cartRecovery).length) patch.cartRecovery = cartRecovery;
  if (Object.keys(frequencyCap).length) patch.frequencyCap = frequencyCap;
  if (Object.keys(patch).length === 0) return { ok: false, error: "Nothing has changed, so nothing was saved." };
  return { ok: true, patch: patch as Partial<WaSettings> };
}

// -- the carts list and the message preview (CM-CARTS) -----------------------------------------------------------------------------

export type CartOutcome = "waiting" | "reminded" | "ordered_after_reminder" | "ordered_before_reminder" | "stopped_by_shopper" | "no_consent" | "not_sent";

export interface CartReminder {
  step: 1 | 2;
  sentAt: string;
  /** The wait this reminder was sent after, in minutes (60 = "1 hour"), or null/absent on a reminder sent before the wait was kept: it is then named by its step. */
  delayMinutes?: number | null;
  /** sent | delivered | read | failed, or null when the message record has expired. */
  status: string | null;
}

export interface CartRow {
  /** The reminder a waiting cart gets next and when it can go out (moved to when the store's reminder hours open); null for any other cart. */
  next: { step: 1 | 2; at: string } | null;
  id: string;
  /** Last 3 digits only, or null for a cart recorded before the list existed. */
  phone: string | null;
  items: string | null;
  totalMinor: number;
  currency: string;
  leftAt: string;
  reminders: CartReminder[];
  outcome: CartOutcome;
  outcomeLabel: string;
  reason: string | null;
  recoveredAt: string | null;
}

export interface CartPage {
  carts: CartRow[];
  nextCursor: string | null;
}

export interface CartPreview {
  available: boolean;
  header: string | null;
  body: string | null;
  footer: string | null;
  buttons: string[];
  note: string;
}

/** One of the store's running offers a second reminder could carry. `allowed` false = it cannot go right now and `why` says so. */
export interface CartOfferChoice {
  campaignId: string;
  title: string;
  depthPercent: number;
  endsAt: string;
  allowed: boolean;
  why: string | null;
}

export interface CartOptions {
  offers: CartOfferChoice[];
  /** The store's time zone, or null when it is not known (quiet hours use it only for a shopper Peakhour cannot place). */
  zone: string | null;
  /** The offer now chosen and whether it can still go out. */
  selected: { campaignId: string | null; title?: string; depthPercent?: number; ok: boolean; why: string | null } | null;
}

export const CART_STOP_NOTE = "Reminders stop as soon as the shopper orders or sends STOP.";

export const OUTCOME_TONE: Record<CartOutcome, "ok" | "info" | "med" | "high"> = {
  waiting: "info",
  reminded: "med",
  ordered_after_reminder: "ok",
  ordered_before_reminder: "med",
  stopped_by_shopper: "high",
  no_consent: "med",
  not_sent: "high",
};

/** "First reminder read", "Second reminder sent": one phrase per reminder, from the message's own delivery state. */
export function reminderPhrase(r: CartReminder): string {
  const which = r.step === 1 ? "First" : "Second";
  const state =
    r.status === "read" ? "read"
    : r.status === "delivered" ? "delivered"
    : r.status === "failed" ? "not delivered"
    : r.status === "queued" ? "sending"
    : r.status === "skipped" ? "not sent"
    : r.status === "sent" || r.status === null ? "sent"
    : "not sent";
  return `${which} reminder ${state}`;
}

// -- CARTS: the page's words ---------------------------------------------------------------------------------------------------------

/** "30 minutes", "1 hour", "2 hours", "24 hours": the wait before a reminder. */
export const delayLabel = (m: number): string => (m === 1440 ? "24 hours" : m % 60 === 0 ? (m === 60 ? "1 hour" : `${m / 60} hours`) : `${m} minutes`);

/** "9 am", "12 pm", "9 pm": a whole hour of the day. */
export function hourWords(h: number): string {
  const x = ((h % 24) + 24) % 24;
  return `${x % 12 === 0 ? 12 : x % 12} ${x < 12 ? "am" : "pm"}`;
}

/** "No messages 9 pm – 9 am": the quiet hours are the rest of the day around the hours a reminder may go out. */
export const quietHoursWords = (w: { startHour: number; endHour: number }): string => `No messages ${hourWords(w.endHour)} – ${hourWords(w.startHour)}`;

/** The row label of a reminder in "By reminder": by step, never by today's delay setting (reminders in the period went out under the setting of their day). The second always follows 24 hours after the first. */
export const reminderLabel = (step: 1 | 2): string => (step === 1 ? "First reminder" : "Second reminder, 24 hours after");

/** A reminder already sent, in the Carts list: "1 hour: read" from the wait recorded when it went out, or "First reminder: read" for one sent before that was kept. Never from today's delay setting. */
export function reminderShort(r: CartReminder): string {
  const state = r.status === "read" ? "read" : r.status === "delivered" ? "delivered" : r.status === "failed" ? "not delivered" : r.status === "queued" ? "sending" : r.status === "skipped" ? "not sent" : "sent";
  // the delay recorded when it went out ("1 hour: read", as drawn); an older reminder has none, so it is named by its step, never by today's setting
  if (typeof r.delayMinutes === "number") return `${delayLabel(r.delayMinutes)}: ${state}`;
  return `${r.step === 1 ? "First" : "Second"} reminder: ${state}`;
}

/** "1-hour", "2-hour", "30-minute", "24-hour": the wait before a reminder, as an adjective. */
export const delayAdjective = (m: number): string => (m % 60 === 0 ? `${m / 60}-hour` : `${m}-minute`);

/**
 * What a cart is now, in the words of the design: "24-hour reminder tomorrow", "Ordered · recovered", "Ordered before a reminder · not counted", "Replied STOP · no more messages".
 * `when` is the day word for a waiting cart's next reminder ("today", "tomorrow", "Thu"), given by the caller from the store's calendar.
 */
export function nowWords(r: Pick<CartRow, "outcome" | "outcomeLabel" | "next">, delayMinutes: number, when: string | null): string {
  switch (r.outcome) {
    case "ordered_after_reminder":
      return "Ordered · recovered";
    case "ordered_before_reminder":
      return "Ordered before a reminder · not counted";
    case "stopped_by_shopper":
      return "Replied STOP · no more messages";
    case "waiting":
      return r.next ? `${r.next.step === 1 ? delayAdjective(delayMinutes) : "24-hour"} reminder${when ? ` ${when}` : ""}` : r.outcomeLabel;
    default:
      return r.outcomeLabel;
  }
}

/** The share of kept reminders that were read, as a whole percent, or a dash when none were kept (never 0%). */
export const readRateWords = (rate: number | null): string => (rate === null ? "—" : `${Math.round(rate * 100)}%`);

/**
 * Message fees in the store's currency, an estimate Meta bills: to the currency's own decimals ("about ₹12.40"), or "under 1 INR" when the whole is less than one unit. No total = no rate for the currency.
 */
export function feesLine(fees: { currency: string; totalMinor: number } | null, formatNumber?: (n: number, o?: Intl.NumberFormatOptions) => string): string {
  const tail = "billed by Meta to your WhatsApp account. No Peaks are used.";
  if (!fees) return "Message fees are billed by Meta to your WhatsApp account. We cannot estimate them for your currency. No Peaks are used.";
  let digits = 2;
  try {
    digits = numberFormatter({ style: "currency", currency: fees.currency }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    /* an unknown currency code: money below falls back to the minor-unit wording */
  }
  if (fees.totalMinor < 10 ** digits) return `Message fees: under 1 ${fees.currency}, ${tail}`;
  return `Message fees: about ${moneyMinor(fees.totalMinor, fees.currency, formatNumber)}, ${tail}`;
}

/**
 * When a waiting cart's next reminder can go out, as a day word in the STORE's calendar: "due now" (its time has come and it goes on the next run), "today", "tomorrow", a short weekday within the week, then the date.
 * With no zone the caller shows the date and time itself (a day word in the browser's zone could be the wrong day).
 */
/** A time zone name this browser can read, or null. Intl throws a RangeError on one it cannot (an api that sends "Not/AZone"), so every formatter asks first. */
export function safeZone(zone: string | null | undefined): string | null {
  if (!zone) return null;
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: zone });
    return zone;
  } catch {
    return null;
  }
}

export function whenWord(atIso: string, now: Date, zone: string): string {
  try {
    // an unreadable zone is the fallback, never a day word cut in the wrong zone
    if (!safeZone(zone)) throw new Error("zone");
    return whenWordIn(atIso, now, zone);
  } catch {
    // an unreadable zone or date: the moment itself, in UTC, never a thrown page
    const t = new Date(atIso);
    return Number.isNaN(t.getTime()) ? "soon" : `${t.toISOString().slice(0, 16).replace("T", " ")} UTC`;
  }
}

function whenWordIn(atIso: string, now: Date, zone: string): string {
  const at = new Date(atIso);
  if (at.getTime() <= now.getTime()) return "due now";
  const n = Math.round((Date.parse(`${dayInZone(at, zone)}T00:00:00Z`) - Date.parse(`${dayInZone(now, zone)}T00:00:00Z`)) / 86_400_000);
  if (n <= 0) return "today";
  if (n === 1) return "tomorrow";
  if (n < 7) return new Intl.DateTimeFormat("en-GB", { timeZone: zone, weekday: "short" }).format(at);
  return new Intl.DateTimeFormat("en-GB", { timeZone: zone, day: "numeric", month: "short" }).format(at);
}
