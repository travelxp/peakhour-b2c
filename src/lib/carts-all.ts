import { delayAdjective, whenWord } from "@/lib/wa-marketing";
import type { StatusTone } from "@/components/console/status-pill";

/**
 * Commerce › Abandoned carts, every checkout with its contact details (`GET /v1/commerce/carts/list`, owner 2026-12-24).
 * ★CONTACT DETAILS stay in memory only: nothing here (or in the hook) writes them to storage, analytics or a persisted cache.
 * The api decides who sees what: `contact: "masked"` answers carry no name, email or full number to hide.
 */

/** The react-query key root of the list. */
export const CARTS_ALL_KEY = "carts-all";

export type CartChannel = "shopify" | "woocommerce" | "amazon";
export type CartGroup = "none" | "reminded" | "ordered";
export type CartFilter = "all" | CartGroup;

export type CartShopper =
  | { removed: true }
  | { withheld: true }
  | { name: string | null; phone: string | null; email: string | null }
  | { phoneLast4: string | null; hasPhone: boolean; given: boolean };

export interface AllCartRow {
  id: string;
  shopper: CartShopper;
  items: Array<{ title: string; quantity: number }>;
  moreItems: boolean;
  totalMinor: number;
  currency: string;
  leftAt: string;
  group: CartGroup;
  status: string;
  lastReminder: { step: 1 | 2; delayMinutes: number | null; status: string | null } | null;
  nextReminder: { step: 1 | 2; at: string } | null;
  firstDelayMinutes: number;
  reasonExpired: boolean;
}

export type CartCounts = Record<CartFilter, number>;

export type AllCartsPage =
  | { channel: CartChannel; support: "not_recorded" | "not_shared" }
  /** `platforms`: the stores the business does have. */
  | { channel: CartChannel; support: "no_store"; platforms?: string[] }
  | { channel: CartChannel; support: "listed"; contact: "full" | "masked"; contactsWithheld?: boolean; zone: string | null; rows: AllCartRow[]; nextCursor: string | null };

export type ListedPage = Extract<AllCartsPage, { support: "listed" }>;

export const CHANNEL_CHIPS: Array<{ key: CartChannel; label: string }> = [
  { key: "shopify", label: "Shopify" },
  { key: "woocommerce", label: "WooCommerce" },
  { key: "amazon", label: "Amazon" },
];

export const FILTER_LABELS: Array<{ key: CartFilter; label: string }> = [
  { key: "all", label: "All" },
  { key: "none", label: "No reminder" },
  { key: "reminded", label: "Reminded" },
  { key: "ordered", label: "Ordered before a reminder" },
];

/**
 * The numbers on the filter chips, counted from the rows. ★ONLY WHEN EVERY CHECKOUT OF THE PERIOD IS LOADED: no other total is counted the same way as this list, so a partly loaded list has no numbers.
 */
export function chipCounts(rows: AllCartRow[], complete: boolean): CartCounts | null {
  if (!complete) return null;
  const counts: CartCounts = { all: rows.length, none: 0, reminded: 0, ordered: 0 };
  for (const r of rows) counts[r.group] += 1;
  return counts;
}

/** A failed read in words, by the api's code. `retry: false` where asking again would get the same answer. */
export function cartsErrorWords(code: string | undefined): { reason: string; retry: boolean } {
  switch (code) {
    case "STORE_RECONNECT":
      return { reason: "Reconnect Shopify in Connected accounts. Nothing was changed.", retry: true };
    case "STORE_PERMISSION":
      return { reason: "Shopify is not letting Peakhour read your carts and their shoppers. Reconnect Shopify in Connected accounts and accept the permissions.", retry: true };
    case "STORE_UNREADABLE":
      return { reason: "Shopify did not answer as expected. Nothing was changed.", retry: true };
    case "BAD_WINDOW":
      // our own words: the api's are written for a caller of the api
      return { reason: "This list only covers periods that start in the last 366 days. Choose a more recent or shorter period.", retry: false };
    case "RATE_LIMITED":
      return { reason: "Too many reloads. Wait a moment and try again.", retry: true };
    default:
      return { reason: "Nothing was changed. Try again in a moment.", retry: true };
  }
}

export function itemsWords(r: Pick<AllCartRow, "items" | "moreItems">): string {
  const names = r.items.map((i) => (i.quantity > 1 ? `${i.title} ×${i.quantity}` : i.title)).join(", ");
  if (!names) return "Items not given";
  return r.moreItems ? `${names} and more` : names;
}

const STATE_WORD: Record<string, string> = { read: "read", delivered: "delivered", failed: "not delivered", queued: "sending", skipped: "not sent" };

function reminderWords(l: NonNullable<AllCartRow["lastReminder"]>): string {
  const name = l.delayMinutes !== null ? `${delayAdjective(l.delayMinutes)} reminder` : `${l.step === 1 ? "First" : "Second"} reminder`;
  return `${name} ${(l.status && STATE_WORD[l.status]) || "sent"}`;
}

const STATUS: Record<string, { tone: StatusTone; label: string; detail?: string }> = {
  reminded: { tone: "med", label: "Reminded, no order yet" },
  ordered_after_reminder: { tone: "ok", label: "Ordered after a reminder" },
  ordered_before_reminder: { tone: "info", label: "Ordered before a reminder", detail: "No reminder needed" },
  ordered: { tone: "info", label: "Ordered", detail: "Reminder records are no longer kept" },
  stopped: { tone: "crit", label: "Sent STOP", detail: "No more messages" },
  no_consent: { tone: "high", label: "No WhatsApp consent", detail: "No reminder sent" },
  no_phone: { tone: "high", label: "No phone number", detail: "No reminder sent" },
  no_contact: { tone: "med", label: "No contact details", detail: "Left before entering any" },
  over_cap: { tone: "med", label: "Over your message limit", detail: "No reminder sent" },
  quiet_hours: { tone: "med", label: "Waiting for the shopper's daytime" },
  // with no `nextReminder`: the reminder hours are read on the shopper's clock, so there is no time to name
  reminder_due: { tone: "med", label: "Reminder goes in the shopper's daytime", detail: "No reminder sent yet" },
  check_due: { tone: "med", label: "To be checked for a reminder", detail: "Timed to the shopper's daytime. No reminder sent yet" },
  too_old: { tone: "med", label: "Too late for a reminder", detail: "No reminder sent" },
  consent_unchecked: { tone: "med", label: "Couldn't check WhatsApp consent", detail: "No reminder sent" },
  send_failed: { tone: "high", label: "WhatsApp couldn't deliver" },
  saved_on_whatsapp: { tone: "info", label: "Already sent the cart by the button" },
  reminders_off: { tone: "med", label: "Reminders were off", detail: "No reminder sent" },
  not_ready: { tone: "med", label: "WhatsApp reminders aren't ready", detail: "No reminder sent" },
  no_reminder: { tone: "med", label: "No reminder sent" },
  no_record: { tone: "med", label: "No record kept", detail: "This cart is older than reminder records" },
};

/** ★Always a date AND a time: with the "Browser default" date format `formatDateTime` gives the time alone, which says nothing about a cart left days ago. */
export const CART_TIME: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" };

/** The browser-default date format only (a saved format is shown as saved). The same, with the year where it is not this year's in the business's zone: "24 Dec" alone does not say which December. */
export function cartTimeOptions(iso: string, now: Date, zone: string | null): Intl.DateTimeFormatOptions {
  const yearOf = (d: Date) => new Intl.DateTimeFormat("en", { year: "numeric", ...(zone ? { timeZone: zone } : {}) }).format(d);
  const left = new Date(iso);
  // an unreadable date: `formatDate` prints its own dash (formatting it here would throw)
  if (Number.isNaN(left.getTime())) return CART_TIME;
  return yearOf(left) === yearOf(now) ? CART_TIME : { ...CART_TIME, year: "numeric" };
}

/** The pill and the line under it. A status this build does not know says "No reminder sent" only when none went. */
export function statusWords(r: AllCartRow, now: Date, zone: string | null, formatDateTime: (iso: string) => string): { tone: StatusTone; label: string; detail: string | null } {
  const last = r.lastReminder ? reminderWords(r.lastReminder) : null;
  // not recorded yet: whether this shopper agreed is not known, so a send is never promised
  if (r.status === "check_due" && r.nextReminder) return { tone: "med", label: `To be checked for a reminder at ${formatDateTime(r.nextReminder.at)}`, detail: "No reminder sent yet" };
  if (r.status === "reminder_due" && r.nextReminder) {
    const wait = r.nextReminder.step === 2 ? "24-hour" : delayAdjective(r.firstDelayMinutes);
    const when = zone ? whenWord(r.nextReminder.at, now, zone) : formatDateTime(r.nextReminder.at);
    return { tone: "med", label: `${wait} reminder ${when}`, detail: last ?? "No reminder sent yet" };
  }
  const s = STATUS[r.status] ?? { tone: "med" as StatusTone, label: last ? "Reminded" : "No reminder sent" };
  if (r.status === "stopped" || r.status === "ordered_before_reminder") return { tone: s.tone, label: s.label, detail: s.detail ?? null };
  if (last) return { tone: s.tone, label: s.label, detail: last };
  const detail = r.status === "no_reminder" ? (r.reasonExpired ? "Reasons are kept for 5 days" : "No reason recorded") : (s.detail ?? null);
  return { tone: s.tone, label: s.label, detail };
}
