/**
 * Abandoned carts, the AC screens (owner approved 2026-12-23; Table Story test 2026-12-23: a checkout was left in Shopify and nothing showed in Peakhour).
 * Shapes and words only, no React, so the rules are testable.
 *
 * ★ THREE STATES FOR EVERY FIELD THAT COMES FROM AN API LANE THAT MAY NOT BE DEPLOYED: `undefined` = an older api that does not send it (the part is HIDDEN),
 * `null` = the api tried and could not read it (the part SAYS so, with Retry), a value = show it. A failed read is never shown as zero, never as "not seen", never as "no consent".
 */
import { WHATSAPP_SETTINGS_HREF } from "@/lib/control-plane";

export type FunnelReason = "no_phone" | "not_opted_in" | "opted_out" | "consent_read_failed" | "held_quiet_hours" | "over_cap" | "too_old" | "send_failed" | "covered_by_cart_button";

export interface Funnel {
  /** The window the counts are for. An api without `?days` sends none: that is 30 (api STATUS_WINDOW_DAYS). */
  windowDays?: number;
  abandoned: number;
  reminded: number;
  orderedAfterReminder: number;
  orderedWithoutReminder: number;
  excluded: Partial<Record<FunnelReason, number>>;
  valueLeft: Array<{ currency: string; minor: number }>;
  /** The same-length window before (for the tiles' change). Absent or null: no change figure is drawn. */
  prior?: Omit<Funnel, "prior" | "windowDays"> | null;
  /** Why counting has not started (api#2755): the zeros are then NOT "nobody abandoned a checkout". `"off"` = reminders are off for this store. Absent/null = counting. A code this screen does not know still reads as "not counting". */
  notCounting?: "stopped" | "off" | DryRunBlocker | null;
}

/** "no_access": Shopify refuses Peakhour customer data at all (protected-customer-data approval or scope), a wider block than "refused" (coordinator 2026-12-23). */
export type ConsentField = "ok" | "refused" | "no_access";

export interface CartTestStatus {
  lastAt: string;
  status: "sent" | "delivered" | "read" | "failed";
  phoneMask: string;
}

export type DryVerdict = "remind_at" | "no_consent" | "no_phone" | "opted_out" | "quiet_hours" | "over_cap" | "too_old" | "ordered" | "not_due" | "consent_read_failed" | "send_failed" | "covered_by_cart_button" | "off";

export interface DryRunCheckout {
  /** null for a completed checkout (Shopify moves updated_at on completion, so there is no real leaving time): show no "left X ago". Contract round 7. */
  leftAt: string | null;
  totalMinor: number;
  currency: string;
  phoneMask: string | null;
  verdict: DryVerdict;
  at: string | null;
  /** `true` only when the order history is complete enough to say "no earlier order"; null = unknown: no first-time label (contract round 9). */
  firstTime: boolean | null;
  /** A first reminder already went for this checkout (so a not_due row means the second is not due). Absent on an older api. */
  reminded?: boolean;
}

/** The api's top-level reason nothing would be sent: one code, or null/absent when nothing blocks. A code this screen does not know still shows a notice. */
export type DryRunBlocker = "no_template" | "no_whatsapp" | "unknown" | "template_not_approved" | "no_store_name" | "no_store_connection" | "no_plan" | "plan_unknown" | (string & {});

/** `remindersOn` / `stopped` / `blocker` are new fields (api#2755): ALL optional, so today's api (which sends none of them) reads as "sending, nothing blocks". */
export type DryRun = { checkouts: DryRunCheckout[]; remindersOn?: boolean; stopped?: boolean; blocker?: DryRunBlocker | null } | { checkouts: null; error: "STORE_READ_FAILED" | "KEY_UNREADABLE" };

export interface CartButtonStatus {
  /** null = the settings could not be read: never drawn as off (contract round 2, 2026-12-23). */
  enabled: boolean | null;
  /** null = the WhatsApp connection could not be read: "Couldn't check WhatsApp" with Try again, never "not ready". */
  whatsappReady: boolean | null;
  /** "quiet_number": WhatsApp is set to "Order messages only", so the api hides the button on the store. Absent = null. */
  hiddenReason?: "quiet_number" | "assistant_paused" | null;
  /** api#2747: the api's own sentence for why the button is not offered (no trailing full stop), e.g. a number shared with another business. Absent on today's api. The Console words quiet_number and assistant_paused itself. */
  notReadyReason?: string | null;
  /** The storefront embed called the proxy in the last 7 days; null = unknown. */
  embedSeen: boolean | null;
  /** The assistant's theme block is on and carries the button, so switching on needs no theme step. null or absent = not known. */
  viaAssistant?: boolean | null;
  /** Shopify holds the switch, so the assistant's block loads the button. Asked only when the switch is on and `viaAssistant`; null or absent = not asked or not known. */
  onStore?: boolean | null;
  counts: { saved: number; ordered: number; newContacts: number; windowDays: number; alreadyOptedIn?: number } | null;
}

/** What the api lanes AC-CONSENT, AC-FUNNEL, AC-TEST, AC-BUTTON add to the cart status. Every one is optional: absent = an older api. */
export interface CartStatusExtras {
  funnel?: Funnel | null;
  shopifyOptIn?: { seen: boolean; lastAt: string | null } | null;
  shopifyConsentField?: ConsentField | null;
  test?: CartTestStatus | null;
  profilePhoneMask?: string | null;
  /** api#2755: why there is no usable phone (NO_PROFILE_PHONE, PROFILE_PHONE_NO_COUNTRY, PHONE_OPTED_OUT); null when there is one or the read failed. Absent on today's api. */
  profilePhoneReason?: string | null;
  shopHandle?: string | null;
  /** The theme editor with the cart button's embed already switched on. null or absent (an older api, no app id) = the plain editor link. */
  cartEmbedUrl?: string | null;
  /** The connected WhatsApp number as it is shown, or null. */
  whatsappNumber?: string | null;
  cartButton?: CartButtonStatus;
  /** ★ A part that could not be READ is named here (null AND named, never "none"). `test: null` without `failed.test` is "no test yet"; `profilePhoneMask: null` without `failed.profilePhoneMask` is "no phone on your profile". */
  failed?: { test?: { reason: "unavailable" }; profilePhoneMask?: { reason: "unavailable" } };
}

// -- the funnel ("Where your N checkouts went") -------------------------------------------------------------------------------------

/** The bars in the drawn order. Plain words for the two reasons that are our own failures. */
export const FUNNEL_ORDER: ReadonlyArray<{ key: "reminded" | "orderedWithoutReminder" | FunnelReason; label: string }> = [
  { key: "reminded", label: "Reminded" },
  { key: "orderedWithoutReminder", label: "Ordered before a reminder" },
  { key: "not_opted_in", label: "No WhatsApp consent" },
  { key: "no_phone", label: "No phone number" },
  { key: "opted_out", label: "Shopper sent STOP" },
  { key: "consent_read_failed", label: "Couldn't check WhatsApp consent" },
  { key: "send_failed", label: "WhatsApp couldn't deliver" },
  { key: "over_cap", label: "Over your message limit" },
  { key: "held_quiet_hours", label: "Waiting for quiet hours to end" },
  { key: "covered_by_cart_button", label: "Already sent the cart by the button" },
  { key: "too_old", label: "Too late to remind" },
];

export type FunnelView =
  | { kind: "hidden" } // an older api: no card
  | { kind: "unread" } // the api could not read the counts: "could not be read" + Retry
  | { kind: "off" } // reminders are off: "Counts start when reminders are on"
  | { kind: "rows"; rows: Array<{ key: string; label: string; count: number }>; total: number };

/** ★ Only reasons with a count above zero get a bar. With reminders off the funnel is not filled (the run writes it), so the card says so instead of drawing zeros. */
export function funnelView(funnel: Funnel | null | undefined, remindersOn: boolean): FunnelView {
  if (funnel === undefined) return { kind: "hidden" };
  if (!remindersOn) return { kind: "off" };
  if (funnel === null) return { kind: "unread" };
  const rows = FUNNEL_ORDER.map(({ key, label }) => ({ key, label, count: key === "reminded" ? funnel.reminded : key === "orderedWithoutReminder" ? funnel.orderedWithoutReminder : (funnel.excluded[key] ?? 0) })).filter((r) => r.count > 0);
  return { kind: "rows", rows, total: funnel.abandoned };
}

// -- setup steps --------------------------------------------------------------------------------------------------------------------

export type StepState = "done" | "todo" | "unknown";
export type StepKey = "whatsapp" | "template" | "consent" | "test";
export interface SetupStep {
  key: StepKey;
  title: string;
  state: StepState;
}

type StepInput = { ready: string; shopifyOptIn?: CartStatusExtras["shopifyOptIn"]; test?: CartStatusExtras["test"]; failed?: CartStatusExtras["failed"] };

/** Step 3 is done when Shopify's consent has been seen; "Not seen yet" when false; "Could not check" when the read failed. ★ A null read is never "done" and never "not seen". */
export function consentStepState(o: CartStatusExtras["shopifyOptIn"]): StepState | null {
  if (o === undefined) return null;
  if (o === null) return "unknown";
  return o.seen ? "done" : "todo";
}

export const CONSENT_STEP_WORDS: Record<StepState, string> = { done: "Done", todo: "Not seen yet", unknown: "Could not check" };

/** The steps a store can see: a step an older api cannot answer is left out (and the "N of M" follows). */
export function setupSteps(r: StepInput): SetupStep[] {
  const steps: SetupStep[] = [
    { key: "whatsapp", title: "Connect WhatsApp", state: r.ready === "unknown" ? "unknown" : r.ready === "no_whatsapp" ? "todo" : "done" },
    { key: "template", title: "Reminder message approved by Meta", state: r.ready === "unknown" ? "unknown" : r.ready === "ready" ? "done" : "todo" },
  ];
  const consent = consentStepState(r.shopifyOptIn);
  if (consent) steps.push({ key: "consent", title: "Ask shoppers for WhatsApp consent at checkout", state: consent });
  if (r.test !== undefined) steps.push({ key: "test", title: "Send yourself a test", state: r.failed?.test ? "unknown" : r.test && r.test.status !== "failed" ? "done" : "todo" });
  return steps;
}

export function setupSummary(steps: SetupStep[]): { done: number; total: number; complete: boolean } {
  const done = steps.filter((s) => s.state === "done").length;
  return { done, total: steps.length, complete: done === steps.length };
}

/** The sentence after "Setup: 3 of 4 done." in the banner (the drawn one when consent is the open step). */
export function setupBannerSentence(steps: SetupStep[], consentField?: ConsentField | null): string {
  const open = steps.find((s) => s.state !== "done");
  if (open?.key === "consent") return open.state === "unknown" ? "We could not check whether Shopify has sent any shopper's WhatsApp consent." : "Shopify has not sent us any shopper's WhatsApp consent yet, so first-time shoppers' checkouts can't get a reminder.";
  if (open?.state === "unknown") return `We could not check: ${open.title.charAt(0).toLowerCase()}${open.title.slice(1)}.`;
  return open ? `Next: ${open.title.charAt(0).toLowerCase()}${open.title.slice(1)}.` : consentFieldWarning(consentField);
}

/** Shown on Set up when the api found Shopify refusing to share the WhatsApp consent field with Peakhour (copy decided by the build lane, for review). */
/** The line for each blocked state, or "" when nothing is wrong or it could not be read (null is never shown as a warning). */
export function consentFieldWarning(f: ConsentField | null | undefined): string {
  return f === "refused" ? CONSENT_REFUSED_LINE : f === "no_access" ? CONSENT_NO_ACCESS_LINE : "";
}

/** Shown on Set up when Shopify gives Peakhour no customer data at all (copy by the build lane, for review). */
export const CONSENT_NO_ACCESS_LINE = "Shopify is not sharing customer consent with Peakhour, so only shoppers who agreed with Peakhour directly (by sending START, or with the cart button) get reminders.";

export const CONSENT_REFUSED_LINE = "Shopify is not sharing WhatsApp consent with Peakhour yet, so shoppers who agree at checkout may not be able to get a reminder.";

// -- Shopify links ------------------------------------------------------------------------------------------------------------------

/** Links into the store's own Shopify admin, from the shop handle. null handle = no link: the page shows the click path only. */
export function shopifyLinks(handle: string | null | undefined): { checkout: string; embeds: string } | null {
  if (!handle || !/^[a-z0-9][a-z0-9-]*$/i.test(handle)) return null;
  const base = `https://admin.shopify.com/store/${handle}`;
  return { checkout: `${base}/settings/checkout`, embeds: `${base}/themes/current/editor?context=apps` };
}

/** ★ The one theme link for the cart button (owner 2026-12-28: one click). `switchedOn`: the editor opens with the button on, so only Save is left, and the words may say so. Only a Shopify activation link counts as that. */
export function cartThemeLink(activate: string | null | undefined, handle: string | null | undefined): { url: string; switchedOn: boolean } | null {
  if (typeof activate === "string" && /^https:\/\/[a-z0-9][a-z0-9-]*\.myshopify\.com\/admin\/themes\/current\/editor\?context=apps&activateAppId=[^&]+$/i.test(activate)) return { url: activate, switchedOn: true };
  const plain = shopifyLinks(handle)?.embeds;
  return plain ? { url: plain, switchedOn: false } : null;
}

// -- the test send -------------------------------------------------------------------------------------------------------------------

/**
 * ★ Review 2026-12-25: the bare route opens the Conversation tab (the first tab); the numbers are on `?tab=settings`, which is WHATSAPP_SETTINGS_HREF.
 * ★ Round 6 (2026-12-25): /dashboard/settings is the business's settings, where a person's number cannot be verified. The number a test goes to is verified in Settings › WhatsApp (VerifiedNumbers: the "Peakhour on WhatsApp" handshake, a verified plt_merchant_contacts row),
 * and the api (build/ac-test, resolveProfilePhone) takes that verified contact FIRST, over any refusal, so it also fixes "no country code" and "country not recognised".
 */
export const TEST_PROFILE_HREF = WHATSAPP_SETTINGS_HREF;
export const TEST_PROFILE_LINK_TEXT = "Verify your number in Settings › WhatsApp";

/** ★ The page says why there is no phone before anyone presses anything (coordinator 2026-12-25): the contract's words for the code, without "Nothing was sent." Absent or an unknown code: null, today's page. The Settings link is for the first two only (an opted-out number is not fixed there). */
export function profilePhoneReasonWords(code: string | null | undefined, canVerify = true): { text: string; profileLink: boolean } | null {
  if (code !== "NO_PROFILE_PHONE" && code !== "PROFILE_PHONE_NO_COUNTRY" && code !== "PHONE_OPTED_OUT") return null;
  const w = testErrorWords(code, undefined, canVerify);
  return { text: w.text.replace(/ Nothing was sent\.$/, ""), profileLink: w.profileLink };
}

/** What a failed test says, from the api's code. NO_PROFILE_PHONE is the one with a link (to the profile settings page). */
// ★ Review round 4 (2026-12-25): only the number's holder can enter the code sent to it, whatever their role, so the link stays.
export const ASK_ADMIN_LINE = "Ask an owner or admin to add your number in Settings › WhatsApp, then enter the code there yourself.";
export function testErrorWords(code: string | undefined, status?: number, canVerify = true): { text: string; profileLink: boolean } {
  switch (code) {
    case "OWNER_ONLY":
      return { text: "Only the store owner can send a test.", profileLink: false };
    case "FORBIDDEN":
      return { text: "Viewers can't send a test message.", profileLink: false };
    // ★ Round 10 (CONTRACT, AC-TEST 2026-12-25): the test-send codes (twelve since 2026-12-25: NO_PLAN, STORE_DETAILS_MISSING, SEND_REJECTED, PHONE_OPTED_OUT; PROFILE_PHONE_COUNTRY_UNKNOWN is retired and never sent), the words as given. The 503 ones are a retry, never "not ready". SEND_FAILED is the api's own wording now.
    case "RATE_LIMITED":
      return { text: "You've sent 5 tests in the last day, which is the limit. Try again tomorrow. Nothing was sent.", profileLink: false };
    // ★ Review 2026-12-25: only owners and admins can register a number (VerifiedNumbers), so anyone else is told to ask (and to enter the code themselves), with the link
    case "NO_PROFILE_PHONE":
      if (!canVerify) return { text: ASK_ADMIN_LINE, profileLink: true };
      return { text: "There is no verified phone number for you, so there is nowhere to send the test. Add and verify your number in the Peakhour Console, under Settings › WhatsApp. Nothing was sent.", profileLink: true };
    case "PROFILE_PHONE_NO_COUNTRY":
      if (!canVerify) return { text: ASK_ADMIN_LINE, profileLink: true };
      return { text: "Your number has no country code. Verify it with + and the country code in the Peakhour Console, under Settings › WhatsApp. Nothing was sent.", profileLink: true };
    case "NOT_READY":
      return { text: "The cart reminder can't be sent yet: WhatsApp isn't connected or the message isn't approved. Nothing was sent.", profileLink: false };
    case "NO_PLAN":
      return { text: "This store has no active plan, so the test can't be sent. Choose a plan to carry on. Nothing was sent.", profileLink: false };
    case "STORE_DETAILS_MISSING":
      return { text: "Your store's name or web address is missing, so the test can't be sent. Nothing was sent.", profileLink: false };
    case "SEND_REJECTED":
      return { text: "WhatsApp refused the test, so it was not sent. Check your WhatsApp account and the message template, then try again.", profileLink: false };
    case "PHONE_OPTED_OUT":
      return { text: "This number has asked Peakhour to stop sending messages, so the test can't go to it. Nothing was sent.", profileLink: false };
    case "READINESS_UNKNOWN":
      return { text: "We couldn't check WhatsApp just now, so the test was not sent. Try again.", profileLink: false };
    case "LIMIT_UNKNOWN":
      return { text: "We couldn't check how many tests you've sent today, so the test was not sent. Try again.", profileLink: false };
    case "REFRESH_UNAVAILABLE":
      return { text: "We couldn't reach Peakhour to renew your session, so the test was not sent. Try again.", profileLink: false };
    case "CONFIG_ERROR":
      return { text: "Peakhour could not reach its server from this page, so the test was not sent. Try again, and tell support if it keeps happening.", profileLink: false };
    case "STOPPED":
      return { text: "Sending is stopped for this business (the emergency stop is on), so no test can go out. Nothing was sent.", profileLink: false };
    case "SEND_FAILED":
      return { text: "We couldn't confirm that the test was sent. Check your phone before you try again.", profileLink: false };
    default:
      break;
  }
  // ★ by status: a 4xx means the api refused before sending; a 5xx or no status (a lost connection) may have sent it
  if (typeof status === "number" && status >= 400 && status < 500) {
    if (status === 401) return { text: "Your session has ended. Sign in again, then send the test. Nothing was sent.", profileLink: false };
    if (status === 403) return { text: "You don't have permission to send a test. Nothing was sent.", profileLink: false };
    if (status === 404) return { text: "We couldn't find the test service for this store. Nothing was sent.", profileLink: false };
    return { text: "The test was not sent. Try again.", profileLink: false };
  }
  return { text: TEST_UNKNOWN_LINE, profileLink: false };
}

/** A part of the status the api could not read: said so, with a retry beside it. Never "no test" or "no number". */
export const TEST_UNREAD_LINE = "We couldn't check just now.";
export const TEST_UNKNOWN_LINE = "We could not confirm whether the test was sent. Check your phone before you try again.";
// ★ Review 2026-12-25: a recorded `failed` is a definite refusal (SEND_REJECTED, a 4xx from Meta); an unknown outcome records nothing, and TEST_UNKNOWN_LINE covers it. So `failed` is worded as not delivered, in the Console's own failed-message words (the funnel's "WhatsApp couldn't deliver", a row's "Not delivered"), never "check your phone".
// Today's api still records `failed` for an unknown outcome for a short while: "wasn't delivered" is acceptable for that gap.
export const TEST_MAYBE_LINE = "WhatsApp couldn't deliver the last test.";
export const TEST_FAILED_LINE = TEST_MAYBE_LINE;

export const TEST_STATUS_WORDS: Record<CartTestStatus["status"], string> = { sent: "Sent", delivered: "Delivered", read: "Delivered and read", failed: "Not delivered" };

/** ★ No ₹, £ or $ beside an action (owner rule; coordinator 2026-12-23 replaces the earlier "INR only" figure): the test line carries no amount. */
export function testFeeLine(): string {
  return "A test is one marketing message, charged like any other.";
}

// -- polling a test send (round 6, 2026-12-25) ------------------------------------------------------------------------------------
export const TEST_POLL_EVERY_MS = 5_000;
export const TEST_POLL_FOR_MS = 120_000;
/** ★ Is this status the NEW test? An older one (before this send) is never taken for it. */
export function isThisTest(test: CartTestStatus | null | undefined, sentAt: string): boolean {
  return !!test && Date.parse(test.lastAt) >= Date.parse(sentAt) - 1000;
}
/** What the poll does next after a send the POST confirmed: refetch the status every 5 s while the new test is still "sent" or not found yet, for at most 2 minutes, only while the page is visible. */
export function testPollNext(a: { test: CartTestStatus | null | undefined; sentAt: string; startedAt: number; now: number; hidden: boolean }): "stop" | "wait" | "refetch" {
  if (a.now - a.startedAt >= TEST_POLL_FOR_MS) return "stop";
  if (isThisTest(a.test, a.sentAt) && a.test!.status !== "sent") return "stop";
  return a.hidden ? "wait" : "refetch";
}

// -- the dry run ---------------------------------------------------------------------------------------------------------------------

/** The note above the dry run when nothing would really go: the emergency stop first (it wins over everything), then reminders off. "" when sending. */
/** ★ The exact codes AC-TEST writes to CONTRACT.md (round 6/8, api build/ac-test), in the order the run asks them. "unknown" and "plan_unknown" are "could not check", never "fine". */
export const BLOCKER_REASON: Record<string, string> = {
  no_template: "the reminder message is not approved yet",
  template_not_approved: "the reminder message is not approved yet",
  no_whatsapp: "WhatsApp is not connected",
  no_store_name: "your business has no name yet",
  no_plan: "there is no active plan",
};
/** ★ CONTRACT round 9: the same sentence on every screen for a store Peakhour cannot read. */
export const NO_STORE_CONNECTION_LINE = "Peakhour can't read this store's checkouts. Reconnect Shopify.";
const BLOCKER_UNREAD = new Set(["unknown", "plan_unknown"]);
export const COUNTS_START_LINE = "Counts start when reminders are on.";
/** The funnel's `notCounting`: why counting has not started, so a funnel of zeros is not read as "nobody abandoned a checkout". "" when counting. */
export function notCountingWords(n: Funnel["notCounting"]): string {
  if (!n) return "";
  if (n === "off") return COUNTS_START_LINE;
  if (n === "stopped") return "Not counting: sending is stopped, so new checkouts are not being counted.";
  if (n === "no_store_connection") return NO_STORE_CONNECTION_LINE;
  // ★ a check that failed is not "Not counting": it is unknown whether counting is on (review 2026-12-25)
  if (BLOCKER_UNREAD.has(n)) return "We could not check whether checkouts are being counted.";
  const w: Record<string, string> = { no_template: "The reminder message is not approved yet.", template_not_approved: "The reminder message is not approved yet.", no_whatsapp: "WhatsApp is not connected.", no_store_name: "Add your business name.", no_plan: "There is no active plan." };
  return `Not counting: ${w[n] ?? "something is stopping reminders."}`;
}

/** ★ A "could not check" code: its line has a Try again button beside it (round 6). */
export const isUnreadCode = (c: string | null | undefined): boolean => !!c && BLOCKER_UNREAD.has(c);
/** ★ Never breaks on a code it does not know: it gets the plain line, and the rows still read "Would". */
export function dryRunBlockerWords(b: DryRunBlocker | undefined, empty = false): string {
  if (!b) return "";
  if (b === "no_store_connection") return NO_STORE_CONNECTION_LINE;
  // ★ on an EMPTY list there are no rows, and the checkouts WERE read (review 2026-12-25)
  if (BLOCKER_UNREAD.has(b)) return empty ? "We could not check whether reminders can go." : "We could not check whether reminders can go, so these rows are what would happen.";
  const why = BLOCKER_REASON[b];
  return why ? `Reminders can't go yet: ${why}, so nothing will be sent.` : "Something is stopping reminders, so nothing will be sent.";
}


/** "20 minutes later", "3 hours later", "2 days later": from the checkout being left to it being completed. */
export function laterWords(fromIso: string, toIso: string): string {
  const m = Math.round((Date.parse(toIso) - Date.parse(fromIso)) / 60_000);
  if (!Number.isFinite(m) || m < 0) return "";
  if (m < 60) return `${m} ${m === 1 ? "minute" : "minutes"} later`;
  const h = Math.round(m / 60);
  if (m < 1440) return `${h} ${h === 1 ? "hour" : "hours"} later`;
  const d = Math.round(m / 1440);
  return `${d} ${d === 1 ? "day" : "days"} later`;
}

/** `fmtDate` is the business-zone date ("2 Dec"); `leftAt` dates the "ordered N minutes later" line (coordinator 2026-12-23: `at` = completedAt for ordered, when the STOP was recorded for opted_out). */
const STOPPED_LINE = "Sending is stopped (the emergency stop is on), so nothing will be sent.";
export function dryRunNotice(r: { remindersOn?: boolean; stopped?: boolean; blocker?: DryRunBlocker | null }, empty = false): string {
  // ★ Review 2026-12-25: a stop AND a store that could not be read are two facts: the stop first, then why the list is missing (the Try again button follows the could-not-check sentence).
  if (r.stopped) return r.blocker === "no_store_connection" || isUnreadCode(r.blocker) ? `${STOPPED_LINE} ${dryRunBlockerWords(r.blocker ?? undefined, empty)}` : STOPPED_LINE;
  if (r.blocker) return dryRunBlockerWords(r.blocker, empty);
  if (r.remindersOn === false) return "Reminders are off, so nothing will be sent.";
  return "";
}

/** One row's verdict as "what Peakhour would do" and why, in the drawn words. `fmt` formats a moment in the business's zone; `fmtDate` is the business-zone date ("2 Dec"). `at` is the order time for ordered, when the STOP was recorded for opted_out (2026-12-23). `sending` false (reminders off or the emergency stop on): a "Remind at" is only what WOULD happen, so it never reads as a promise. */
export function dryRunWords(c: Pick<DryRunCheckout, "verdict" | "at" | "firstTime"> & { leftAt?: string | null; reminded?: boolean }, fmt: (iso: string) => string, fmtDate: (iso: string) => string = fmt, sending = true): { what: string; why: string } {
  const when = c.at ? fmt(c.at) : "";
  switch (c.verdict) {
    case "remind_at":
      return { what: when ? `${sending ? "Remind at" : "Would remind at"} ${when}` : sending ? "Will be reminded" : "Would be reminded", why: c.firstTime === false ? "agreed at an earlier checkout" : "" };
    case "no_consent":
      return { what: "No reminder", why: c.firstTime ? "first-time shopper, no WhatsApp consent" : "no WhatsApp consent" };
    case "no_phone":
      return { what: "No reminder", why: "no phone number on the checkout" };
    case "quiet_hours":
      return { what: when ? `${sending ? "Waits until" : "Would wait until"} ${when}` : sending ? "Waits" : "Would wait", why: "quiet hours" };
    case "opted_out":
      return { what: "Never", why: c.at ? `shopper sent STOP on ${fmtDate(c.at)}` : "shopper sent STOP" };
    case "ordered":
      // ★ no duration: `leftAt` of an ordered row is null (Shopify moved updated_at on completion), so "ordered N minutes later" would be invented (contract round 7, 2026-12-24)
      return { what: "Nothing to do", why: c.at ? `ordered ${fmt(c.at)}` : "ordered" };
    case "over_cap":
      return { what: "No reminder", why: "over your message limit" };
    case "too_old":
      return { what: "No reminder", why: "left too long ago" };
    case "not_due":
      return c.reminded ? { what: "Already reminded", why: "" } : { what: "Not due yet", why: when ? `first reminder ${sending ? "at" : "would be at"} ${when}` : "" };
    case "consent_read_failed":
      return { what: "Could not check", why: "couldn't check WhatsApp consent" };
    // ★ api#2747: the shopper's own WhatsApp cart is being reminded, so the checkout reminder is held. The funnel's own words for that outcome (FUNNEL_ORDER), never "Not checked".
    case "covered_by_cart_button":
      return { what: "No reminder", why: "already sent the cart by the button" };
    case "send_failed":
      return { what: "Not delivered", why: "WhatsApp couldn't deliver it" };
    case "off":
      return { what: "Reminders are off", why: "switch them on to send" };
    default:
      // a verdict this screen does not know (a newer api): shown plainly, never a crash
      return { what: "Not checked", why: "" };
  }
}

// -- the cart button -----------------------------------------------------------------------------------------------------------------

/** The cart code in the preview is a sample, never a real one: the store's initials and a fixed tail. */
export function sampleCartCode(storeName: string | null | undefined): string {
  const initials = (storeName ?? "").split(/\s+/).filter(Boolean).map((w) => w[0]!.toUpperCase()).join("").slice(0, 2);
  return `${initials || "AB"}-8K2Q`;
}

/** Under the funnel: saved carts are not Shopify checkouts, so a line, not a bar (coordinator 2026-12-23). Nothing when none or unread. */
export function buttonSavedLine(b: CartButtonStatus | undefined): string {
  const n = b?.counts?.saved;
  return typeof n === "number" && n > 0 ? `Also ${n} ${n === 1 ? "cart" : "carts"} saved on WhatsApp with the button.` : "";
}

/** The overview read asks the funnel for the page's own days; the api takes 7, 14, 30, 60 or 90, so a custom range asks for the nearest (the lower one on a tie). */
export const FUNNEL_DAYS = [7, 14, 30, 60, 90] as const;
export function funnelDays(windowDays: number): (typeof FUNNEL_DAYS)[number] {
  return FUNNEL_DAYS.reduce((best, d) => (Math.abs(d - windowDays) < Math.abs(best - windowDays) ? d : best));
}

/** The funnel's window in days: what the api says, or 30 when it sends none. */
export const funnelWindowOf = (f: { windowDays?: number }): number => f.windowDays ?? 30;

/** "Could get a reminder" for the window before, the same way as now; null while prior is absent or has no breakdown (the figure cannot be computed, so no change is drawn). */
export function couldGetPrior(prior: Funnel["prior"]): number | null {
  return prior && prior.excluded && typeof prior.reminded === "number" ? couldGetReminder(prior as Funnel) : null;
}

/** The setup row in Reminder settings: "Setup 3 of 4 done: WhatsApp consent at checkout not seen yet." The first open step, named. */
export function setupRowWords(steps: SetupStep[]): string {
  const { done, total } = setupSummary(steps);
  const open = steps.find((s) => s.state !== "done");
  const what = !open
    ? ""
    : open.key === "consent"
      ? `WhatsApp consent at checkout ${open.state === "unknown" ? "could not be checked" : "not seen yet"}`
      : `${open.title.charAt(0).toLowerCase()}${open.title.slice(1)} ${open.state === "unknown" ? "could not be checked" : "not done yet"}`;
  return `Setup ${done} of ${total} done${what ? `: ${what}` : ""}.`;
}

/** The button row in Reminder settings. */
export const QUIET_NUMBER_LINE = "WhatsApp is set to Order messages only, so shoppers would not get their cart back.";

/** The line for a button the api hides on the store; "" otherwise (absent is null). */
export const ASSISTANT_PAUSED_LINE = "Your assistant is paused, so the button is hidden.";
export const buttonHiddenWords = (b: Partial<CartButtonStatus>): string => (b.hiddenReason === "quiet_number" ? QUIET_NUMBER_LINE : b.hiddenReason === "assistant_paused" ? ASSISTANT_PAUSED_LINE : "");

/** ★ A line may point a shopper-reach gap at the cart button only when the button can work: WhatsApp read as ready and the api is not hiding it (review 2026-12-24). Absent or unread = do not point. */
export const buttonPointable = (b: Partial<CartButtonStatus> | undefined): boolean => !!b && b.whatsappReady === true && !b.hiddenReason;

/**
 * ★ A button that cannot show for a reason `hiddenReason` does not name (api#2747): WhatsApp is not connected (no reason), or the number is shared with another business (the api's own sentence in `notReadyReason`, long, no full stop).
 * "" when WhatsApp is ready, could not be read (that has its own Try again line) or the Console already has words for the reason.
 */
export function buttonNotReadyWords(b: Partial<CartButtonStatus>): string {
  if (b.whatsappReady !== false || buttonHiddenWords(b)) return "";
  const why = typeof b.notReadyReason === "string" ? b.notReadyReason.trim().replace(/[.\s]+$/, "") : "";
  return why ? `${why}. The button is hidden.` : "WhatsApp is not connected, so the button is hidden. Connect or reconnect WhatsApp.";
}

/** ★ Why the button cannot work, for the card (owner 2026-12-28: a blocked state says why and offers one button that fixes it). null = not blocked, or WhatsApp could not be read (that has its own Try again). */
export type CartButtonBlock = { kind: "quiet_number" | "assistant_paused" | "not_connected" } | { kind: "shared"; sentence: string };
export function cartButtonBlock(b: Partial<CartButtonStatus>): CartButtonBlock | null {
  if (b.hiddenReason === "quiet_number" || b.hiddenReason === "assistant_paused") return { kind: b.hiddenReason };
  if (b.whatsappReady !== false) return null;
  const why = typeof b.notReadyReason === "string" ? b.notReadyReason.trim().replace(/[.\s]+$/, "") : "";
  return why ? { kind: "shared", sentence: `${why}.` } : { kind: "not_connected" };
}

/**
 * ★ Is there a theme step left? (owner 2026-12-28: the Console asked for one where the assistant's block already carries the button.)
 * "none" only on a KNOWN fact: a shopper's page has asked for the button (`embedSeen`; the api then reads no theme), or the assistant carries it and, once on, Shopify holds it. Unread or unknown is never "none".
 */
export type CartThemeStep = "none" | "add" | "unconfirmed" | "unknown";
export function cartThemeStep(b: Partial<CartButtonStatus>): CartThemeStep {
  if (b.embedSeen === true) return "none";
  if (b.viaAssistant === false) return "add";
  if (b.viaAssistant !== true) return "unknown";
  return b.enabled === true && b.onStore !== true ? "unconfirmed" : "none";
}

/** The same words as the Shopify app's card. */
export const NOT_ON_STORE_LINE = "We can't confirm your store has it yet. Turn it off and on again, or open your theme and press Save.";
export const THEME_UNKNOWN_LINE = "We couldn't check your theme. If the button isn't on your cart, turn it on in your theme and press Save.";
/** Where the link switches it on. */
export const THEME_UNKNOWN_SAVE_LINE = "We couldn't check your theme. If the button isn't on your cart, open your theme and press Save. The button is already switched on there.";
export const THEME_ADD_SAVE_LINE = "Open your theme and press Save. The button is already switched on there.";

/** ★ three states: a failed read is "unread", never "not_ready". */
export const buttonWhatsappState = (b: Pick<CartButtonStatus, "whatsappReady">): "ready" | "not_ready" | "unread" => (b.whatsappReady === null ? "unread" : b.whatsappReady ? "ready" : "not_ready");

export function buttonRowWords(b: CartButtonStatus): { text: string; action: string } {
  // the row names what stops the button first: a failed WhatsApp read, then a quiet number
  if (b.whatsappReady === null) return { text: "Couldn't check WhatsApp.", action: "Open" };
  if (buttonHiddenWords(b)) return { text: buttonHiddenWords(b), action: "Open" };
  if (buttonNotReadyWords(b)) return { text: buttonNotReadyWords(b), action: "Open" };
  if (b.enabled === null) return { text: "Couldn't read the cart button setting.", action: "Open" };
  return b.enabled ? { text: "On, in the cart page and cart drawer.", action: "Change" } : { text: "Off until you turn it on.", action: "Set it up" };
}

// -- review round 1 (coordinator 2026-12-23) ----------------------------------------------------------------------------------------

/** ★ "Could get a reminder" = everyone with a phone and consent: reminded (this includes those who then ordered) + held for quiet hours + over the limit + the send failed + held because the cart button already sent the link. */
export function couldGetReminder(f: Funnel): number {
  const x = f.excluded;
  return f.reminded + (x.held_quiet_hours ?? 0) + (x.over_cap ?? 0) + (x.send_failed ?? 0) + (x.covered_by_cart_button ?? 0);
}

/** The funnel's own window in a change line: never the page's compare label (the funnel answers its own window, not the page's). */
export const funnelVsLabel = (windowDays: number): string => `vs the ${windowDays} days before`;

/** One line when the page's window is not the funnel's ("Checkout counts: last 30 days"); nothing when they match or the funnel is absent. */
export function funnelWindowLine(funnel: { windowDays?: number } | null | undefined, pageDays: number): string {
  if (!funnel) return "";
  const n = funnelWindowOf(funnel);
  return n !== pageDays ? `Checkout counts: last ${n} days` : "";
}

/** The hint under the cart button switch. */
export function buttonHintWords(enabled: boolean | null): string {
  return enabled === null ? "Couldn't read the cart button setting." : enabled ? "On, in the cart page and cart drawer." : "Off until you turn it on.";
}

/**
 * ★ "Absent" is ONLY a missing route: the api's own router answers an unknown path with 404, code NOT_FOUND and the message "Route not found" (peakhour-api src/index.ts app.notFound). Any other 404 or NOT_FOUND
 * (a business or a store that is not found, say) is a real failure: it shows the error with Retry, never a silent gap.
 */
export const ROUTE_NOT_FOUND_MESSAGE = "Route not found";
export function isAbsentRead(e: { status?: number; code?: string; message?: string } | null | undefined): boolean {
  return !!e && e.status === 404 && e.code === "NOT_FOUND" && e.message === ROUTE_NOT_FOUND_MESSAGE;
}

/** A setup row's number is its place in the steps the store can see (an older api leaves rows out). */
export function stepNumber(steps: SetupStep[], key: StepKey): number | null {
  const i = steps.findIndex((s) => s.key === key);
  return i < 0 ? null : i + 1;
}
