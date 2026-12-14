import { ApiError } from "@/lib/api";
import type {
  ConversationMessage,
  ConversationPage,
  ConversationPageParam,
  MerchantContact,
} from "@/lib/api/control-plane";
import { WHATSAPP_SETTINGS_HREF } from "@/lib/control-plane";
import { calendarDay, previousDay } from "@/lib/control-plane-activity";

/**
 * The pure half of the Conversation tab (WA M6) on `/dashboard/settings/whatsapp`.
 *
 * The tab shows the signed-in user's own WhatsApp conversation with Peakhour,
 * read from `GET /v1/control-plane/conversation` (api#1529). As with the rest
 * of this page, `vitest` runs in `environment: "node"` with no render tests, so
 * every decision the tab makes lives here and the component does layout.
 *
 * What the api returns, and so what every sentence below must agree with:
 * - the platform threads of the numbers THIS USER verified on THIS BUSINESS;
 * - a number another user also holds verified, on any business, is skipped;
 * - ONLY THIS BUSINESS'S TURNS (owner answer 2026-10-21, item 19). The thread
 *   is per number, so the api decides per line (`lineBelongsToBusiness`):
 *   - a line Peakhour labelled with this business shows from the time the
 *     user verified the number HERE;
 *   - an unlabelled line (from before the labels, or sent while the number was
 *     verified on more than one business) shows only when the number is
 *     verified on this business alone, and only from its `historyBoundary`:
 *     the newest `verifiedAt`/`revokedAt` on any of its rows, on any business;
 * - a thread keeps at most its latest 50 messages;
 * - a verification code is never recorded, and the digest and alerts are not
 *   sent from Peakhour's number yet, so they are not in the thread;
 * - a refusal is a 403, never an empty page;
 * - pages: the last few days (a `since` window), then `nextCursor` for older.
 */

// ── The cache entry ───────────────────────────────────────────────────────

export const CONTROL_PLANE_CONVERSATION_KEY = "/v1/control-plane/conversation";

/**
 * One cache entry per org, business AND user, and per place the tab opened on.
 * The api answers for the caller's own numbers on the session's business, so
 * the same business reads a different conversation for each teammate. The
 * anchor (`anchorKeyPart`) is last: a jump to a date is a different list of
 * pages from the latest one. The path stays first so a prefix invalidation
 * reaches every entry.
 */
export function conversationKey(
  orgId: string | null | undefined,
  businessId: string | null | undefined,
  userId: string | null | undefined,
  /** Whose chat is shown (an owner or admin may open anyone's); each person has their own pages. */
  contactId: string | null | undefined,
  anchor: string,
) {
  return [
    CONTROL_PLANE_CONVERSATION_KEY,
    orgId ?? null,
    businessId ?? null,
    userId ?? null,
    contactId ?? null,
    anchor,
  ] as const;
}

// ── Where the tab opens (owner answer 2026-10-21, item 20) ─────────────────

/**
 * The tab opens on the last this-many CALENDAR days in the display zone
 * (today and the two before it), then loads older ones on scroll.
 * ★Calendar days, not 72 hours (review R1): a merchant reads "the last 3
 * days" as dates, and a DST day is not 24 hours.
 */
export const RECENT_DAYS = 3;

/**
 * Where the tab opens: the latest messages (the last `RECENT_DAYS` calendar
 * days IN `timeZone`, the zone the tab shows its dates in).
 */
export type ConversationAnchor = { kind: "latest"; timeZone: string };

export function latestAnchor(timeZone: string): ConversationAnchor {
  return { kind: "latest", timeZone };
}
/** The cache key part before the display zone is known (nothing is fetched). */
const PENDING_KEY_PART = "pending";

export function anchorKeyPart(anchor: ConversationAnchor | null): string {
  if (!anchor) return PENDING_KEY_PART;
  return `latest@${anchor.timeZone}`;
}

function dayKeyFormat(timeZone: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
}

/** The calendar day an instant falls on in `timeZone`, as `YYYY-MM-DD` (the Activity tab's own helper). */
export function dayKeyIn(ms: number, timeZone: string): string {
  return calendarDay(new Date(ms), timeZone);
}

/**
 * The first instant of `day` in `timeZone` (epoch ms).
 *
 * ★NOT `Date.UTC(day) - offset`: the offset at local midnight is not the offset
 * at UTC midnight on a DST day, and some zones skip midnight altogether. It is
 * the earliest instant whose local date is `day`, found by bisection between
 * two instants that bracket it for every zone (offsets run from -12h to +14h).
 * ★NEVER THE HOST'S ZONE: no local-time constructor is used.
 */
export function zonedDayStart(day: string, timeZone: string): number {
  // ★Memoised (review R2): about 27 formats per call, for an answer that never
  //  changes for one day and zone.
  const key = `${day}@${timeZone}`;
  const hit = DAY_START_CACHE.get(key);
  if (hit !== undefined) return hit;
  const start = bisectDayStart(day, timeZone);
  if (DAY_START_CACHE.size > 512) DAY_START_CACHE.clear();
  DAY_START_CACHE.set(key, start);
  return start;
}

const DAY_START_CACHE = new Map<string, number>();

function bisectDayStart(day: string, timeZone: string): number {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const utcMidnight = Date.UTC(y, m - 1, d);
  let lo = utcMidnight - 15 * 60 * 60 * 1000; // its local date is before `day`
  let hi = utcMidnight + 15 * 60 * 60 * 1000; // its local date is `day` or after
  const fmt = dayKeyFormat(timeZone);
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (fmt.format(new Date(mid)) >= day) hi = mid;
    else lo = mid;
  }
  return hi;
}

/**
 * A page as the query asks for it: the window the tab opens on (`recent`, the
 * last `RECENT_DAYS` days), or a step older from a page it holds. ★`recent` names no instant: the clock is read when the page is
 * FETCHED (`apiPageParam`), never during render, so a refresh of the latest
 * window measures its 3 days from the refresh.
 */
export type ConversationQueryParam =
  | { kind: "recent"; timeZone: string }
  /** A search opens on the newest matches of the whole chat, not on the last 3 days. */
  | { kind: "all" }
  | { kind: "older"; cursor: string };

/** The page the tab opens on. */
export function initialConversationParam(anchor: ConversationAnchor, searching = false): ConversationQueryParam {
  return searching ? { kind: "all" } : { kind: "recent", timeZone: anchor.timeZone };
}

/** What the api is asked for: a window becomes its instants (half-open). */
export function apiPageParam(param: ConversationQueryParam, nowMs: number): ConversationPageParam {
  switch (param.kind) {
    case "recent": {
      // Today in the zone, and the RECENT_DAYS - 1 days before it.
      let first = dayKeyIn(nowMs, param.timeZone);
      for (let i = 1; i < RECENT_DAYS; i++) first = previousDay(first);
      return { kind: "window", since: new Date(zonedDayStart(first, param.timeZone)).toISOString() };
    }
    case "all":
      return { kind: "latest" };
    case "older":
      return param;
  }
}

/**
 * A page as the cache holds it. A 403 is an ANSWER, not a transient failure:
 * the api has refused this user this conversation, so it is stored as a
 * `refused` entry. That way it is not retried, it survives a refetch (react-query
 * resets `error` at the start of every fetch of a query with no data), and the
 * view can never fall through to the empty state.
 */
export type ConversationEntry =
  | {
      kind: "page";
      messages: ConversationMessage[];
      nextCursor: string | null;
    }
  | { kind: "refused"; reason: ConversationRefusal };

/**
 * Which 403 it was. `FORBIDDEN` is a refusal of this user (a lapsed membership,
 * a business outside the org). `NO_ORG`/`NO_BUSINESS` mean the server's session
 * has no org or business selected, which the user fixes by choosing it again.
 */
export type ConversationRefusal = "forbidden" | "no_scope";

function statusOf(error: unknown): number | undefined {
  return error instanceof ApiError ? error.status : undefined;
}

/** True for the api's refusal (`403 FORBIDDEN`, and `NO_ORG`/`NO_BUSINESS`). */
export function isConversationRefusal(error: unknown): error is ApiError {
  return statusOf(error) === 403;
}

function refusalOf(error: ApiError): ConversationRefusal {
  return error.code === "NO_ORG" || error.code === "NO_BUSINESS" ? "no_scope" : "forbidden";
}

/** The query function: one page, with a refusal turned into an entry. */
export async function fetchConversationEntry(
  fetchPage: (param: ConversationPageParam) => Promise<ConversationPage>,
  param: ConversationQueryParam,
  nowMs: number,
): Promise<ConversationEntry> {
  try {
    const page = await fetchPage(apiPageParam(param, nowMs));
    return {
      kind: "page",
      messages: page.messages,
      nextCursor: page.nextCursor,
    };
  } catch (error) {
    if (isConversationRefusal(error)) {
      return { kind: "refused", reason: refusalOf(error) };
    }
    throw error;
  }
}

/**
 * The OLDER page after the last (oldest) one, or null when there is none.
 * react-query's `getNextPageParam`: the cache holds the newest page first.
 */
export function olderConversationParam(last: ConversationEntry): ConversationQueryParam | null {
  return last.kind === "page" && last.nextCursor ? { kind: "older", cursor: last.nextCursor } : null;
}

/**
 * Retry once on a server or network failure (the app's default), and on the two
 * transient 4xx (408 timeout, 429 rate limit). Never on any other 4xx: a 400 is
 * a malformed request and a 401 is handled by the api client, so asking again
 * only delays the answer.
 */
export function shouldRetryConversation(failureCount: number, error: unknown): boolean {
  const status = statusOf(error);
  const transient = status === 408 || status === 429;
  if (status !== undefined && status >= 400 && status < 500 && !transient) return false;
  return failureCount < 1;
}

// ── What the tab shows ────────────────────────────────────────────────────

/**
 * Every page in reading order, oldest first. The cache holds the NEWEST page
 * first (each later page is older), and each page is oldest first within itself.
 */
export function orderedMessages(entries: readonly ConversationEntry[]): ConversationMessage[] {
  const out: ConversationMessage[] = [];
  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i]!;
    if (entry.kind === "page") out.push(...entry.messages);
  }
  return out;
}

export type ConversationView =
  | { kind: "loading" }
  | { kind: "offline" }
  | { kind: "failed" }
  | { kind: "refused"; reason: ConversationRefusal }
  | { kind: "empty" }
  | { kind: "messages"; messages: ConversationMessage[] };

/**
 * Which body the tab renders.
 *
 * - A refusal wins over everything, held messages included: a 403 on a later
 *   page or a refresh means the api no longer lets this user read the
 *   conversation, so the messages already on screen are taken away too.
 * - With nothing loaded, a failure is "failed", a paused (offline) query is
 *   "offline", and only then is it "loading". `isLoading` would miss the paused
 *   case and fall through to the empty state.
 * - "empty" is earned only by pages that answered with no messages AND with
 *   nothing older to load. ★A quiet last 3 days is not an empty conversation:
 *   older days are still to show.
 */
export function conversationView(input: {
  entries: readonly ConversationEntry[] | undefined;
  status: "pending" | "error" | "success";
  fetchStatus: "fetching" | "paused" | "idle";
}): ConversationView {
  const { entries } = input;
  const refused = entries?.find((e) => e.kind === "refused");
  if (refused) return { kind: "refused", reason: refused.reason };
  if (entries === undefined) {
    if (input.status === "error") return { kind: "failed" };
    if (input.fetchStatus === "paused") return { kind: "offline" };
    return { kind: "loading" };
  }
  const messages = orderedMessages(entries);
  if (messages.length > 0) return { kind: "messages", messages };
  const last = entries[entries.length - 1];
  const more = last?.kind === "page" && last.nextCursor !== null;
  return more ? { kind: "messages", messages } : { kind: "empty" };
}

// ── The empty state ───────────────────────────────────────────────────────

/**
 * Why there is nothing to show, as far as the client can tell.
 *
 * The api answers an empty page in several cases it does not tell apart: no
 * verified number, a verified number nobody has written on, and a number that
 * someone else also holds verified (which is skipped). The contacts read
 * (`GET /contacts`, this business only) separates the first from the rest, so:
 * - `no-number`: this user has no verified or pending row on this business (a
 *   revoked row counts as none);
 * - `pending`: they have a row still waiting for its code, and none verified;
 * - `verified`: they hold a verified number, so the empty answer is real, but
 *   the client cannot rule out a shared number;
 * - `unknown`: the contacts could not be read, so no reason is claimed.
 */
export type ConversationEmptyReason = "no-number" | "pending" | "verified" | "unknown";

export function conversationEmptyReason(
  contacts: readonly MerchantContact[] | undefined,
  userId: string | null | undefined,
): ConversationEmptyReason {
  if (contacts === undefined || !userId) return "unknown";
  const mine = contacts.filter((c) => c.userId === userId);
  if (mine.some((c) => c.status === "verified")) return "verified";
  if (mine.some((c) => c.status === "pending")) return "pending";
  return "no-number";
}

export interface ConversationEmptyCopy {
  text: string;
  link?: { href: string; label: string };
}

/** The Numbers & routing tab: the absence of `?tab=` on this page. */
export const CONVERSATION_NUMBERS_HREF = WHATSAPP_SETTINGS_HREF;

export function conversationEmptyCopy(
  reason: ConversationEmptyReason,
  isAdmin: boolean,
): ConversationEmptyCopy {
  switch (reason) {
    case "no-number":
      return isAdmin
        ? {
            text: "You have no verified number on this business, so there is no conversation to show. Register and verify your number, then message Peakhour from it.",
            link: { href: CONVERSATION_NUMBERS_HREF, label: "Go to Numbers & routing" },
          }
        : {
            text: "You have no verified number on this business, so there is no conversation to show. Only an Owner or Admin can register your number; once it is verified, message Peakhour from it.",
            link: { href: CONVERSATION_NUMBERS_HREF, label: "See who is verified" },
          };
    case "pending":
      return {
        text: "Your number on this business is not verified yet, so there is no conversation to show. Enter the code Peakhour sent you to finish verifying it, or send a new code if it has expired.",
        link: { href: CONVERSATION_NUMBERS_HREF, label: "Go to Numbers & routing" },
      };
    case "verified":
      return {
        text: "No messages for this business since your number was verified. When you message Peakhour from it, or Peakhour messages you, the conversation appears here. A number that someone else has also verified is never shown, and while your number is verified on more than one business, a message Peakhour could not tie to one of them is not shown on any.",
      };
    case "unknown":
      return {
        text: "No messages to show. Peakhour could not check your numbers just now, so it cannot say why.",
        link: { href: CONVERSATION_NUMBERS_HREF, label: "Check your numbers" },
      };
  }
}

// ── Copy ──────────────────────────────────────────────────────────────────

export const CONVERSATION_TITLE = "Chat with Peakhour";

export const CONVERSATION_LEDE =
  "What a teammate and Peakhour have said to each other on WhatsApp, from the numbers verified on this business.";

/**
 * What the tab does and does not include. Each sentence is a rule of the api's
 * read (see the module docblock); the multi-business sentence is api#1529's
 * open owner question, described as it behaves today.
 */
export const CONVERSATION_SCOPE_NOTE = [
  "Owners and admins can open any verified teammate's chat; everyone else sees only their own.",
  "Only this business's messages are shown: if you verified the same number on another business too, each business shows its own.",
  "A message Peakhour could not tie to one business, because it was sent while the number was verified on more than one, is not shown on any of them.",
  "A message Peakhour labelled with this business shows from when you verified the number here; an older, unlabelled one shows only from the last time that number was verified or removed on any business.",
  "Peakhour keeps each number's latest 50 messages.",
  "A number that someone else has also verified is left out, because its conversation would include their messages.",
  "Verification codes are never shown, and weekly digests and alerts are not shown here yet.",
].join(" ");

/** Under the conversation when it opened on the latest messages. */
export const CONVERSATION_RECENT_NOTE = `Showing the last ${RECENT_DAYS} days first. Press "Show older days" for more.`;

export const CONVERSATION_REFUSED_TITLE = "You can't see this conversation";

export const CONVERSATION_REFUSED_TEXT =
  "Peakhour refused to show this conversation to your account on this business. This happens when you are no longer an active member of the organisation, or the business is not part of it. Ask an Owner to check your access.";

/** `NO_ORG`/`NO_BUSINESS`: the session lost its selection; nothing is wrong with the account. */
export const CONVERSATION_NO_SCOPE_TEXT =
  "Peakhour does not know which business you are working in right now. Choose your business again from the business switcher, then check again.";

export function conversationRefusedText(reason: ConversationRefusal): string {
  return reason === "no_scope" ? CONVERSATION_NO_SCOPE_TEXT : CONVERSATION_REFUSED_TEXT;
}

export const CONVERSATION_FAILED_TEXT = "Couldn't load this chat";

export const CONVERSATION_OFFLINE_TEXT =
  "Waiting for a connection to load your conversation.";

/** Who said a line, from the viewer's side: `merchant` is the viewer's own number. */
export function senderLabel(sender: ConversationMessage["sender"]): string {
  return sender === "merchant" ? "You" : "Peakhour";
}
