/**
 * WA T4: the Inbox composer's decisions, kept out of the markup so each one can
 * be tested with a fixed clock and a fixed error.
 *
 * Contract: api#1528 (WA T3), `POST /v1/meta/whatsapp/conversations/:threadId/reply`
 * and `/reply-template`, and the thread read's `replyWindowEndsAt`, `source`
 * and `authorUserId`.
 *
 * ★★THE ONE RULE EVERY FUNCTION HERE SERVES: A REPLY MUST NEVER REACH A SHOPPER
 * TWICE BECAUSE OF SOMETHING THIS SCREEN SAID. The api makes a repeat of the
 * same idempotency key and the same words harmless (it answers from the first
 * attempt), so the composer keeps the key for as long as the words are the
 * same, and the copy only ever invites a resend when the key makes it safe.
 *
 * @package peakhour-b2c
 */

import { ApiError } from "@/lib/api";
import { STUDIO_LIST_CAP } from "@/lib/wa-studio-limits";

export { STUDIO_LIST_CAP };

/** The api's own bound on a free-text reply (`HUMAN_REPLY_MAX_LENGTH`). */
export const REPLY_TEXT_MAX = 4096;
/** The api's bound on one template value (`zTemplateValue`). */
export const TEMPLATE_VALUE_MAX = 1024;
/** The api's bounds on a template's value counts (`zHumanReplyTemplateBody`). */
export const TEMPLATE_HEADER_VALUES_MAX = 10;
export const TEMPLATE_BODY_VALUES_MAX = 20;
/** How often an escalated thread is re-read, so a shopper's answer shows up
 *  while somebody is replying to them (spec-wa T4: every 5s). */
export const THREAD_POLL_MS = 5_000;
/** How often any other open thread is re-read: the list's own 30s. */
export const THREAD_IDLE_POLL_MS = 30_000;
/** How often the 24h badge re-reads the clock. Its finest unit is a minute. */
export const WINDOW_TICK_MS = 30_000;

// ── The 24-hour window ───────────────────────────────────────────────

export interface ReplyWindow {
  /** Free text is allowed. */
  open: boolean;
  label: string;
  tone: "ok" | "warning" | "closed";
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/**
 * The 24-hour customer-service window, as the api judges it.
 *
 * ★OPEN ONLY WHILE `now < endsAt`: the api's rule is
 * `now - lastInboundAt < 24h`, so the instant itself is closed. A null
 * `replyWindowEndsAt` means the window never opened; an unparseable one is
 * read the same way, never as open.
 *
 * ★`now` IS A PARAMETER, from a ticking clock (`createSharedClock`). An idle page does not
 * re-render, and a poll that returns the same thread does not re-render it
 * either, so a badge reading `Date.now()` in render would keep "1h left" on a
 * window that closed an hour ago.
 *
 * ★THE LABEL ROUNDS DOWN. "3h left" with 3h59m to go understates; "4h left"
 * with 3h01m to go is a promise the api will break.
 */
export function replyWindow(
  endsAt: string | null | undefined,
  now: number,
  closedFor: string | null = null,
): ReplyWindow {
  const end = endsAt ? Date.parse(endsAt) : NaN;
  // ★`closedFor`: the api answered OUTSIDE_24H while this window's end was
  //  current (review R1). A browser clock running behind the server's would
  //  otherwise keep offering free text, and every Send would be the same 409.
  //  A newer shopper message moves `endsAt`, which releases it.
  if (!Number.isFinite(end) || now >= end || (closedFor !== null && closedFor === endsAt)) {
    return { open: false, label: "24h window closed", tone: "closed" };
  }
  const left = end - now;
  if (left >= HOUR) {
    return { open: true, label: `${Math.floor(left / HOUR)}h left to reply`, tone: left < 2 * HOUR ? "warning" : "ok" };
  }
  if (left >= MINUTE) {
    return { open: true, label: `${Math.floor(left / MINUTE)}m left to reply`, tone: "warning" };
  }
  return { open: true, label: "Under a minute left to reply", tone: "warning" };
}

// ── Who wrote each message ───────────────────────────────────────────

export interface SenderContext {
  contactName: string | null;
  currentUserId: string | null;
  /** A team member's display name, or null when we cannot name them. */
  memberName: (userId: string) => string | null;
}

export interface MessageLike {
  role: string;
  source?: "phone" | "inbox";
  authorUserId?: string | null;
}

/**
 * Who sent a message, as the bubble labels it.
 *
 * ★A MERCHANT LINE HAS TWO ORIGINS AND THEY ARE NOT THE SAME PERSON. `phone` is
 * the business's own WhatsApp app (a coexistence echo), which any of the team
 * may be holding, so it is not "You". `inbox` names its author where the api
 * recorded one (`authorUserId`); a reply from the Shopify admin records none,
 * and a member we cannot look up is "a team member" rather than a guess.
 */
export function senderLabel(m: MessageLike, ctx: SenderContext): string {
  if (m.role === "user") return ctx.contactName?.trim() || "Shopper";
  if (m.role === "assistant") return "Peakhour AI";
  if (m.source === "inbox") {
    const id = m.authorUserId ?? null;
    if (id && ctx.currentUserId && id === ctx.currentUserId) return "You · Inbox";
    const name = id ? ctx.memberName(id) : null;
    return `${name || "A team member"} · Inbox`;
  }
  return "Business phone";
}

/** `SenderContext.memberName` from the org's member list (`GET /v1/auth/team/members`):
 *  the name, else the email, else null. */
export function memberNameLookup(
  members: Array<{ userId: string; name: string | null; email: string }> | undefined,
): (userId: string) => string | null {
  return (userId) => {
    const m = members?.find((x) => x.userId === userId);
    return m?.name?.trim() || m?.email?.trim() || null;
  };
}

// ── Messenger and Instagram threads ──────────────────────────────────

/** A Messenger or Instagram direct-message thread: `messenger:<pageId>:<key>` or `instagram:<igAccountId>:<key>`. */
export type DmThreadChannel = "messenger" | "instagram";

export function dmChannelOfThread(threadId: string | null | undefined): DmThreadChannel | null {
  // the api's own shape (`parseDmThread`): a malformed id is not a DM thread
  const m = /^(messenger|instagram):[0-9]{1,32}:[0-9a-f]{32}$/.exec(threadId ?? "");
  return m ? (m[1] as DmThreadChannel) : null;
}

/** The api's bound on a Messenger or Instagram reply (`TEXT_MAX` in `dm-conversations.ts`); WhatsApp's is `REPLY_TEXT_MAX`. */
export const DM_REPLY_TEXT_MAX = 2000;

/** The longest free-text reply this thread's channel takes. */
export function replyTextMax(threadId: string | null | undefined): number {
  return dmChannelOfThread(threadId) ? DM_REPLY_TEXT_MAX : REPLY_TEXT_MAX;
}

/**
 * What the api says when a DM reply is refused for the 24-hour rule: the same words as `OUTSIDE_WINDOW_DM_MESSAGE` in
 * peakhour-api `services/support/dm-conversations.ts`. ★Messenger and Instagram have no template to fall back on (WhatsApp's
 * template picker is WhatsApp's alone), so a closed window is a sentence and a disabled box, never a picker. The two files are
 * not one module, so a test pins this text; change both together.
 */
export function dmOutsideWindowMessage(channel: DmThreadChannel): string {
  return `It has been more than 24 hours since this customer last messaged, and ${channel === "messenger" ? "Messenger" : "Instagram"} only allows replies within 24 hours. You can reply once they message you again.`;
}

/** The slice of `GET /v1/meta/dm/status`'s `pages` the line above the composer needs. */
export interface DmPageLike {
  pageId: string;
  pageName: string | null;
  instagramUsername: string | null;
  /** `instagram.enabled` of the status row: an account that is switched off is not the one replying. */
  instagram?: { enabled: boolean };
}

/**
 * ★NAMED ONLY WHEN THE NAME IS CERTAIN. A Messenger thread's key holds the Page's id, so its Page is looked up. An Instagram
 * thread's key holds the Instagram account's id, which the status does not list: its username is used only when exactly one
 * connected Page has a switched-on Instagram account, and the plain line is shown otherwise rather than a guess.
 */
function dmReplyingAsLine(threadId: string, channel: DmThreadChannel, pages: ReadonlyArray<DmPageLike> | null | undefined): string {
  if (channel === "messenger") {
    const id = threadId.split(":")[1];
    const name = pages?.find((p) => p.pageId === id)?.pageName?.trim();
    return name ? `Replying as ${name} on Messenger` : "Replying on Messenger";
  }
  const linked = (pages ?? [])
    .filter((p) => p.instagram?.enabled !== false)
    .map((p) => p.instagramUsername?.trim().replace(/^@/, ""))
    .filter((u): u is string => Boolean(u));
  return linked.length === 1 ? `Replying as @${linked[0]} on Instagram` : "Replying on Instagram";
}

/** The channel a saved reply is scoped to for this thread: the picker shows the replies for it and the ones with no scope. */
export function savedReplyChannelFor(threadId: string): "whatsapp" | "facebook" | "instagram" {
  const dm = dmChannelOfThread(threadId);
  return dm === "messenger" ? "facebook" : dm === "instagram" ? "instagram" : "whatsapp";
}

// ── "Replying as" ────────────────────────────────────────────────────

/** The phone-number id a thread belongs to: `whatsapp:<phoneNumberId>:<waId>`. */
export function threadPhoneNumberId(threadId: string): string | null {
  const parts = threadId.split(":");
  if (parts.length < 3 || parts[0] !== "whatsapp" || !parts[1]) return null;
  return parts[1];
}

export interface ConnectionLike {
  /** `GET /connection`'s `connected`: false, with no number id, when the business has no WhatsApp connection at all. */
  connected?: boolean;
  phoneNumberId?: string;
  phoneNumber?: string;
}

/** INBOX: said instead of a reply box when the chat's number is not the one connected now. The api refuses a send there too (SF14). */
export const OLD_NUMBER_REASON = "This chat came in on an old number; replies can't be sent from it.";

/**
 * Whether the connected number is the thread's.
 *
 * ★"old" ONLY WHEN THE CONNECTION HAS ANSWERED AND IS ANOTHER NUMBER (or none): while it is loading, or failed to load, nothing is known, and
 * a reply box is not taken away on a guess (the api still refuses a send from a number that is not connected). A thread with no number in
 * its id (Messenger, Instagram, X, a malformed id) has no number to compare.
 */
export function threadNumberState(threadId: string, conn: ConnectionLike | null | undefined): "current" | "old" | "unknown" {
  const pnid = threadPhoneNumberId(threadId);
  if (!pnid || !conn) return "unknown";
  if (conn.phoneNumberId === pnid) return "current";
  if (conn.phoneNumberId || conn.connected === false) return "old";
  return "unknown";
}

/** "•••• 3210": the last four digits of a display number, never the rest (the line sits on a screen a viewer and a shared desk can see). */
export function maskPhone(display: string | null | undefined): string | null {
  const digits = (display ?? "").replace(/\D/g, "");
  if (digits.length < 4) return null;
  return `•••• ${digits.slice(-4)}`;
}

/**
 * The line above the composer.
 *
 * ★IT NAMES THE THREAD'S OWN NUMBER, from the thread (INBOX). The api sends from the thread's own number, never from the client's choice,
 * so the number named is the one in the thread's id: the connection's display number is used only when the connection IS that number.
 * The line never falls back to a generic sentence once the number is known; a thread on a number that is no longer connected has no
 * reply box at all (`OLD_NUMBER_REASON`).
 *
 * Since api#1530 `GET /connection`'s `phoneNumber` is the active number's own display, and is absent when the row does not list it:
 * the line then names the business and the channel without a number.
 */
export function replyingAsLine(
  threadId: string,
  conn: ConnectionLike | null | undefined,
  dmPages?: ReadonlyArray<DmPageLike> | null,
  businessName?: string | null,
): string {
  const dm = dmChannelOfThread(threadId);
  if (dm) return dmReplyingAsLine(threadId, dm, dmPages);
  const name = businessName?.trim();
  const head = name ? `Replying as ${name} on WhatsApp` : "Replying on WhatsApp";
  const masked = threadNumberState(threadId, conn) === "current" ? maskPhone(conn?.phoneNumber) : null;
  return masked ? `${head} · ${masked}` : head;
}

// ── What the composer offers ─────────────────────────────────────────

const ROLE_RANK: Record<string, number> = { owner: 40, admin: 30, editor: 20, viewer: 10 };

/** The api's `requireRole("editor")`: editor, admin or owner. */
export function canReply(role: string | null | undefined): boolean {
  return (ROLE_RANK[role ?? ""] ?? 0) >= ROLE_RANK.editor;
}

export type ComposerMode =
  | { kind: "readonly"; reason: string }
  /** `takesOver`: the assistant still holds this conversation, so sending a reply pauses it (the api escalates on the send). */
  | { kind: "text"; takesOver: boolean }
  | { kind: "template"; reason: string; takesOver: boolean };

/**
 * The line under the box while the assistant still holds the conversation (Inbox phase 2). ★Typing and sending IS the takeover: there is
 * no separate "Take over" step to find first. The api escalates the thread in the same act as the send (`sendHumanReply`), and says
 * so; "Return to AI" is the way back.
 */
export const TAKES_OVER_NOTE = "Sending a reply pauses the assistant on this conversation until you press Hand back to assistant.";

/**
 * X has no reply window (its api answers `replyWindowEndsAt: null`), so an X thread must never read as "the 24 hours have passed" and
 * fall to the WhatsApp template picker: free text is always on offer there. Every other thread keeps the window the api sent.
 */
export function windowFor(threadId: string, win: ReplyWindow): ReplyWindow {
  return threadId.startsWith("x:") ? { open: true, label: "", tone: "ok" } : win;
}

/**
 * What sits under the message pane.
 *
 * ★A REPLY BOX FOR EVERY THREAD AN EDITOR CAN ANSWER (Inbox phase 2). It used to appear only after a separate Take over, which a
 * person typing to a customer had to know to press first. The api already takes a thread over on the first send, so the box is
 * offered on an assistant-held thread too, with a note (`TAKES_OVER_NOTE`) that sending pauses the assistant. A viewer gets the
 * reason and no box.
 */
export function composerMode(args: {
  status: string;
  role: string | null | undefined;
  window: ReplyWindow;
  threadId?: string;
  /** INBOX: `threadNumberState`; "old" = the chat's number is not connected, so nothing can be sent from it. */
  numberState?: "current" | "old" | "unknown";
}): ComposerMode {
  if (!canReply(args.role)) {
    return {
      kind: "readonly",
      reason: "You can read this conversation, but replying to shoppers needs Editor access or above.",
    };
  }
  if (args.numberState === "old") return { kind: "readonly", reason: OLD_NUMBER_REASON };
  const takesOver = args.status !== "escalated";
  if (args.window.open) return { kind: "text", takesOver };
  // ★NO TEMPLATE MODE FOR A MESSENGER OR INSTAGRAM THREAD: a closed window disables the box and says why, in the api's own sentence.
  const dm = dmChannelOfThread(args.threadId);
  if (dm) return { kind: "readonly", reason: dmOutsideWindowMessage(dm) };
  return {
    kind: "template",
    takesOver,
    reason:
      "It has been more than 24 hours since this shopper last messaged, so WhatsApp only allows an approved template.",
  };
}

/**
 * Put a saved reply into the box (Inbox phase 2). ★IT ADDS TO WHAT IS THERE, ON A NEW LINE, and refuses rather than truncating when the
 * result would pass the WhatsApp text limit: a reply cut short mid-sentence is worse than one the person shortens. `ok: false` tells the
 * picker the reply did not go in, so it is not counted as used.
 */
export function insertSavedReply(current: string, body: string, max: number = REPLY_TEXT_MAX): { ok: true; text: string } | { ok: false } {
  const add = body.trim();
  if (!add) return { ok: false };
  const base = current.trimEnd();
  const text = base ? `${base}\n\n${add}` : add;
  return text.trim().length > max ? { ok: false } : { ok: true, text };
}

// ── One idempotency key per compose attempt ──────────────────────────

export interface Attempt {
  /** The words this key was minted for (`replySignature`). */
  sig: string;
  key: string;
  /** The api answered REPLY_OUTCOME_UNKNOWN for this key: it will never send
   *  under it again, and a fresh key is a deliberate second send. */
  unknown: boolean;
}

export type ReplyPayload =
  | { kind: "text"; text: string }
  | { kind: "template"; templateId: string; params?: { header?: string[]; body?: string[] } }
  // Inbox rich messages: a product card, a checkout link and an attached image or PDF. All go through the same attempt/key/confirm
  // rules as a text, and are free-form (inside the 24-hour window only).
  | { kind: "product"; productId: string }
  | { kind: "checkout"; items: Array<{ productId: string; variantId: string; quantity: number }> }
  // A file chosen from Drive (row D7): the api reads its bytes from R2 by `mediaId`, so nothing is uploaded from the browser.
  | { kind: "media"; mediaId: string; file: { name: string; size: number; type: string }; caption?: string };

/**
 * The words a key is bound to, as the api binds them (`payloadOf`): the text,
 * or the template id and its values.
 *
 * ★THE TEXT IS TRIMMED HERE AND IN WHAT IS SENT. The api does not trim, so "hi"
 * and "hi " are two replies to it; a space added while waiting on a lost
 * connection would otherwise mint a new key and send the reply twice.
 */
export function replySignature(p: ReplyPayload): string {
  switch (p.kind) {
    case "text":
      return JSON.stringify(["text", p.text.trim()]);
    case "template":
      return JSON.stringify(["template", p.templateId.toLowerCase(), p.params?.header ?? [], p.params?.body ?? []]);
    case "product":
      return JSON.stringify(["product", p.productId.toLowerCase()]);
    case "checkout":
      return JSON.stringify(["checkout", p.items.map((i) => [i.productId.toLowerCase(), i.variantId, i.quantity])]);
    case "media":
      // the Drive file's identity (the same file chosen again is the same send) and its caption
      return JSON.stringify(["media", p.mediaId.toLowerCase(), (p.caption ?? "").trim()]);
  }
}

/**
 * The attempt a send goes out under.
 *
 * ★THE SAME WORDS KEEP THE SAME KEY, so pressing Send again after a lost
 * connection, a SEND_FAILED or a double click asks the api about the first
 * attempt instead of making a second. New words get a new key. A key the api
 * called unknown is never reused (it answers "unknown" for ever); the caller
 * asks the person to confirm before this mints its replacement.
 */
export function attemptFor(prev: Attempt | null, sig: string, mint: () => string): Attempt {
  if (prev && prev.sig === sig && !prev.unknown) return prev;
  return { sig, key: mint(), unknown: false };
}

/**
 * Whether Send must first be confirmed: a reply may already have reached the
 * shopper and nobody has checked yet.
 *
 * ★ANY WORDS, NOT ONLY THE SAME ONES (review R3). Adding a full stop to the
 * reply that may have arrived made it "new words", which skipped the confirm,
 * minted a key and could send a near-identical second copy. The warning says
 * "before sending anything else", and the confirm holds it to that until a
 * send succeeds.
 */
export function needsResendConfirm(prev: Attempt | null): boolean {
  return Boolean(prev?.unknown);
}

/**
 * The attempt a refused send leaves behind: marked unknown when the outcome is
 * unknown, dropped (the next send mints a key, with no confirm) when nothing
 * was certainly sent, and otherwise the same key.
 *
 * ★A CONFIRMED RESEND THAT WAS REFUSED STAYS CONFIRMABLE (review R2). `prev`
 * is the attempt before this send. When it was unknown, the earlier reply may
 * still have reached the shopper, and a refusal of this one says nothing about
 * that one. So the confirm holds, as `needsResendConfirm` promises, until a
 * send succeeds.
 */
export function attemptAfterError(
  sent: Attempt,
  copy: Pick<ReplyErrorCopy, "attempt">,
  prev: Attempt | null = null,
): Attempt | null {
  if (copy.attempt === "unknown") return { ...sent, unknown: true };
  if (copy.attempt !== "fresh") return sent;
  return prev?.unknown ? { ...sent, unknown: true } : null;
}

/**
 * The error left on screen once the person edits the draft: an unknown outcome
 * stays (it is about what the shopper may already have), and anything else is
 * about words that are no longer in the box (review R3).
 */
export function errorAfterEdit(error: ReplyErrorCopy | null, prev: Attempt | null): ReplyErrorCopy | null {
  return prev?.unknown ? error : null;
}

/**
 * The request a send makes (api#1528). ★The text goes out trimmed, the same
 * words `replySignature` bound the key to; the template's values only when it
 * has some.
 */
export function replyRequest(
  threadId: string,
  payload: ReplyPayload,
  idempotencyKey: string,
): { path: string; body: Record<string, unknown> } {
  const base = `/v1/meta/whatsapp/conversations/${encodeURIComponent(threadId)}`;
  if (payload.kind === "text") {
    return { path: `${base}/reply`, body: { text: payload.text.trim(), idempotencyKey } };
  }
  if (payload.kind === "product") return { path: `${base}/send-product`, body: { productId: payload.productId, idempotencyKey } };
  if (payload.kind === "checkout") return { path: `${base}/send-checkout-link`, body: { items: payload.items, idempotencyKey } };
  if (payload.kind === "media") {
    const caption = (payload.caption ?? "").trim();
    return {
      path: `${base}/reply-media`,
      body: { mediaId: payload.mediaId, ...(caption ? { caption } : {}), idempotencyKey },
    };
  }
  return {
    path: `${base}/reply-template`,
    body: { templateId: payload.templateId, ...(payload.params ? { params: payload.params } : {}), idempotencyKey },
  };
}

/**
 * Whether a send may start. ★THE KEYBOARD NEVER CONFIRMS (review R2): after an
 * unknown outcome the confirmation IS the "Send again anyway" button, and a
 * Ctrl/Cmd+Enter from someone typing as usual has not read it.
 */
export function maySend(args: { problem: string | null; pending: boolean; confirm: boolean; via: "button" | "keyboard" }): boolean {
  if (args.problem || args.pending) return false;
  return !(args.via === "keyboard" && args.confirm);
}

/**
 * A key the api accepts (`[A-Za-z0-9._:-]`, 8..128).
 *
 * ★`crypto.randomUUID` IS ONLY THERE IN A SECURE CONTEXT (review R3). Over
 * plain http (a LAN address, a staging host) it is undefined, and a throw here
 * happened before the send's try, so a click did nothing and said nothing. The
 * fallback is unique enough for a key that is scoped to one thread and words.
 */
export function mintIdempotencyKey(rand: { randomUUID?: () => string } | undefined = globalThis.crypto): string {
  if (typeof rand?.randomUUID === "function") return `inbox-${rand.randomUUID()}`;
  return `inbox-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}-${Math.random().toString(36).slice(2, 12)}`;
}

// ── What a refusal means ─────────────────────────────────────────────

export interface ReplyErrorCopy {
  title: string;
  detail: string;
  /** "unknown" marks the attempt so the next send of the same words must be
   *  confirmed and goes out under a new key. "fresh" drops it: nothing was
   *  sent, and the next send goes out under a new key with no confirm. */
  attempt: "keep" | "unknown" | "fresh";
  /** Re-read the template list: the error says it is out of date. */
  refetchTemplates: boolean;
  /** The api says the 24h window is closed: believe it over this browser's
   *  clock (`replyWindow`'s `closedFor`). */
  closesWindow: boolean;
}

const NOTHING_SENT = "Nothing was sent.";
/** The codes every channel answers with whose own sentence stands even when the status is a 5xx: the api said what it knows. */
export const OWN_ANSWER_ON_5XX: ReadonlySet<string> = new Set(["REPLY_OUTCOME_UNKNOWN", "REPLY_IN_PROGRESS"]);
/** WhatsApp's: those two, and a send the carrier refused (`SEND_FAILED`, told apart by `details.outcome`). A website chat has no carrier, so it takes only the shared two. */
const KNOWN_ON_5XX: ReadonlySet<string> = new Set([...OWN_ANSWER_ON_5XX, "SEND_FAILED"]);
const SAME_TEXT_IS_SAFE =
  "Pressing Send again without changing anything is safe: if it did reach WhatsApp, it will not go out twice.";

function serverMessage(err: ApiError, fallback: string): string {
  const m = err.message?.trim();
  return m && m !== "Request failed" ? m : fallback;
}

/** Ends a sentence the api may have left open: Meta's reasons arrive without a
 *  full stop. A stop already there may sit inside a closing quote or bracket;
 *  a trailing colon, semicolon, comma or dash gives way to the stop. */
function asSentence(s: string): string {
  if (/[.!?…]["'”’)\]]*$/.test(s)) return s;
  return `${s.replace(/[\s:;,\-–—]+$/, "")}.`;
}

/**
 * What a `SEND_FAILED` knows about the message (api#1530, `details.outcome`).
 *
 * ★ONLY AN EXPLICIT `"not_sent"` IS CERTAIN. `"unknown"`, a missing `details`
 * (an api from before #1530) or any other shape is read as unknown, the answer
 * that is safe for both cases.
 */
export function sendFailedOutcome(details: unknown): "not_sent" | "unknown" {
  return typeof details === "object" && details !== null && (details as { outcome?: unknown }).outcome === "not_sent"
    ? "not_sent"
    : "unknown";
}

/**
 * The sentence for each way a reply can fail.
 *
 * ★★EACH ONE SAYS WHETHER THE SHOPPER GOT SOMETHING, because that is what the
 * person decides on:
 *  - `REPLY_OUTCOME_UNKNOWN` never says "failed, try again". The api could not
 *    tell whether WhatsApp delivered it; a resend could be a second copy.
 *  - `SEND_FAILED` is two cases, told apart by `details.outcome` (api#1530):
 *    `not_sent` (WhatsApp refused it) says "Nothing was sent" and drops the
 *    key, with no confirm; anything else may have delivered, and asks for a
 *    check before a confirmed resend.
 *  - A lost connection or a 5xx is the same unknown, with the same safe advice.
 */
export function replyErrorCopy(err: unknown, kind: ReplyPayload["kind"] = "text", threadId?: string): ReplyErrorCopy {
  const copy = replyErrorCopyOf(err, kind, threadId);
  const dm = dmChannelOfThread(threadId);
  if (!dm) return copy;
  // ★ON A MESSENGER OR INSTAGRAM THREAD THE CARRIER IS NOT WHATSAPP: the api's own sentences already name the right one, and the ones
  //  written here say whose it is.
  const carrier = dm === "messenger" ? "Messenger" : "Instagram";
  // a Page has no phone number: this one is not a rewrite of WhatsApp's sentence
  if (err instanceof ApiError && err.code === "NOT_FOUND") return { ...copy, detail: `It may have been deleted. ${NOTHING_SENT}` };
  return { ...copy, title: copy.title.replaceAll("WhatsApp", carrier), detail: copy.detail.replaceAll("WhatsApp", carrier) };
}

function replyErrorCopyOf(err: unknown, kind: ReplyPayload["kind"], threadId: string | undefined): ReplyErrorCopy {
  const base = { attempt: "keep" as const, refetchTemplates: false, closesWindow: false };
  // ★A 5XX THAT CARRIES THE API'S OWN ANSWER IS THAT ANSWER (SA-12). "Outcome unknown" and "still being handled" are the api telling us what it knows;
  //  read as a bare 5xx they became "pressing Send again is safe", the one sentence an unknown outcome must never say.
  if (!(err instanceof ApiError) || err.code === "PARSE_ERROR" || (err.status >= 500 && !KNOWN_ON_5XX.has(err.code ?? ""))) {
    return {
      ...base,
      title: "We lost touch before WhatsApp answered",
      detail: `We can't tell yet whether this reply went. ${SAME_TEXT_IS_SAFE}`,
    };
  }
  switch (err.code) {
    case "REPLY_OUTCOME_UNKNOWN":
      return {
        ...base,
        attempt: "unknown",
        title: "We can't tell whether this reply arrived",
        detail:
          "WhatsApp didn't confirm it either way. Check this conversation, or the shopper's chat, before sending anything else: sending it again could deliver it twice.",
      };
    case "REPLY_IN_PROGRESS":
      return {
        ...base,
        title: "This reply is still being handled",
        detail: "We are still waiting on WhatsApp for this exact message, and it will not go out twice. Check the conversation in a moment.",
      };
    case "SEND_FAILED":
      // ★CERTAIN ONLY ON `not_sent` (api#1530): WhatsApp refused it on every
      //  attempt, so no confirm is asked for. ★A FRESH KEY, NOT THE SAME ONE
      //  (review R1): the api's release of the claim is best-effort, and a
      //  claim left `sending` answers the same key with REPLY_IN_PROGRESS and
      //  later "outcome unknown", a double-send alarm about a message that was
      //  never sent. Nothing went, so a new key cannot make a second copy.
      //  A template refusal re-reads the list: Meta may have paused it.
      if (sendFailedOutcome(err.details) === "not_sent") {
        return {
          ...base,
          attempt: "fresh",
          title: "WhatsApp didn't accept this reply",
          detail: `${asSentence(serverMessage(err, "WhatsApp did not accept the message."))} ${NOTHING_SENT}`,
          refetchTemplates: kind === "template",
        };
      }
      // ★OTHERWISE MARKED UNKNOWN (review R2). On a cut connection the api has
      //  already settled this key as unknown and says "check before sending it
      //  again"; adding "pressing Send again is safe" beneath that contradicted
      //  it, and invited an edit, which is a new key and a possible second copy.
      //  An api from before #1530 sends no `details` for a certain refusal
      //  either: there the confirm costs one click and sends once.
      //  ★The api's unknown sentence already ends "Check the conversation
      //  before sending it again." (review R1), so ours is not added twice.
      {
        const said = asSentence(serverMessage(err, "WhatsApp didn't confirm the message."));
        return {
          ...base,
          attempt: "unknown",
          title: "This reply may not have been sent",
          detail: /check (?:the|this) conversation before sending it again/i.test(said)
            ? said
            : `${said} Check this conversation before sending it again.`,
        };
      }
    case "OUTSIDE_24H": {
      // ★A MESSENGER OR INSTAGRAM THREAD GETS THE API'S SENTENCE, NOT WHATSAPP'S TEMPLATE ADVICE: there is no template to pick.
      const dm = dmChannelOfThread(threadId);
      if (dm) {
        return {
          ...base,
          title: "The 24-hour window has closed",
          detail: `${serverMessage(err, dmOutsideWindowMessage(dm))} ${NOTHING_SENT}`,
          closesWindow: true,
        };
      }
      return {
        ...base,
        title: "The 24-hour window has closed",
        detail: `WhatsApp only allows an approved template for this shopper now. ${NOTHING_SENT}`,
        closesWindow: true,
      };
    }
    case "STATUS_CHANGED":
      return {
        ...base,
        title: "This conversation changed hands",
        detail: `${serverMessage(err, "Refresh it and try again.")} ${NOTHING_SENT}`,
      };
    // Messenger and Instagram only: the Page's connection is gone, or the reply is over the channel's length. Nothing went out in either.
    case "CHANNEL_UNAVAILABLE": {
      const dm = dmChannelOfThread(threadId);
      return {
        ...base,
        title: `${dm === "instagram" ? "Instagram" : dm === "messenger" ? "Messenger" : "This channel"} isn't available right now`,
        detail: `${serverMessage(err, "Check your Meta connection in Connected accounts.")} ${NOTHING_SENT}`,
      };
    }
    case "TEXT_TOO_LONG":
      return {
        ...base,
        title: "This reply is too long",
        detail: `${serverMessage(err, `It must be at most ${DM_REPLY_TEXT_MAX.toLocaleString("en-US")} characters.`)} ${NOTHING_SENT}`,
      };
    case "WHATSAPP_UNAVAILABLE":
      return {
        ...base,
        title: "WhatsApp isn't available right now",
        detail: `${serverMessage(err, "Check your WhatsApp connection in Connected accounts.")} ${NOTHING_SENT}`,
      };
    case "NOT_FOUND":
      return {
        ...base,
        title: "This conversation isn't available any more",
        detail: `It may now belong to a different WhatsApp number. ${NOTHING_SENT}`,
      };
    case "TEMPLATE_NOT_FOUND":
      return {
        ...base,
        title: "That template no longer exists",
        detail: `Pick another one. ${NOTHING_SENT}`,
        refetchTemplates: true,
      };
    case "TEMPLATE_NOT_APPROVED":
      return {
        ...base,
        title: "That template isn't approved",
        detail: `WhatsApp has not approved it, or no longer does, so it cannot be sent. ${NOTHING_SENT}`,
        refetchTemplates: true,
      };
    case "TEMPLATE_UNSUPPORTED":
      return {
        ...base,
        title: "This template can't be sent from the Inbox",
        detail: `${serverMessage(err, "Pick another one.")} ${NOTHING_SENT}`,
      };
    case "TEMPLATE_PARAMS":
      return {
        ...base,
        title: "The template's values don't fit",
        detail: `${serverMessage(err, "Check each value.")} ${NOTHING_SENT}`,
      };
    case "MARKETING_NOT_ALLOWED":
      return {
        ...base,
        title: "This shopper hasn't agreed to marketing messages",
        // ★"COUNTS AS", because the api also goes by Meta's re-categorisation,
        //  which this screen cannot see (review R1): a template the picker
        //  calls utility can be refused here.
        detail: `This template counts as marketing (by its category, or because Meta re-categorised it), so it cannot be sent to them. A utility template can. ${NOTHING_SENT}`,
      };
    case "VALIDATION_ERROR":
      return {
        ...base,
        title: "This reply can't be sent as written",
        // ★/reply-template answers VALIDATION_ERROR too (review R1): its values,
        //  not a text length, are what it judged.
        detail:
          kind === "template"
            ? `Each template value must be filled in, at most ${TEMPLATE_VALUE_MAX.toLocaleString("en-US")} characters, with no line break or tab. ${NOTHING_SENT}`
            : kind === "product" || kind === "checkout" || kind === "media"
              ? `${serverMessage(err, "Check what you chose and try again.")} ${NOTHING_SENT}`
              : `It must not be empty, and must be at most ${replyTextMax(threadId).toLocaleString("en-US")} characters. ${NOTHING_SENT}`,
      };
    // Inbox rich messages. Each one is refused BEFORE anything is claimed or sent, so each says so.
    case "MEDIA_REFUSED":
      return {
        ...base,
        attempt: "fresh",
        title: "This file can't be sent",
        detail: `${serverMessage(err, "Choose a JPEG or PNG image or a PDF of up to 4 MB.")} ${NOTHING_SENT}`,
      };
    case "PRODUCT_NOT_FOUND":
      return {
        ...base,
        attempt: "fresh",
        title: "That product isn't in your catalogue any more",
        detail: `${serverMessage(err, "Search again and pick it from the list.")} ${NOTHING_SENT}`,
      };
    case "CHECKOUT_UNAVAILABLE":
      return {
        ...base,
        attempt: "fresh",
        title: "A checkout link can't be built for this",
        detail: `${serverMessage(err, "Check the products on the link.")} ${NOTHING_SENT}`,
      };
    case "FORBIDDEN":
      return {
        ...base,
        title: "You don't have permission to reply",
        detail: `Replying to shoppers needs Editor access or above. ${NOTHING_SENT}`,
      };
    default:
      // ★NOT "NOTHING WAS SENT" (review R2). The api client answers with the
      //  FIRST response's code when its 401-refresh or CSRF retry gets back
      //  something unreadable, and that retry may have reached the api and
      //  sent. The same words keep the same key, so a resend is still safe.
      return {
        ...base,
        title: "We couldn't confirm this reply",
        detail: `${serverMessage(err, "Something went wrong while sending.")} ${SAME_TEXT_IS_SAFE}`,
      };
  }
}

/** The 200 bodies (`{ ok:true, data }`). A repeat is a different shape. */
export type ReplyResult =
  | { threadId: string; duplicate: true; sentAt: string | null }
  | {
      threadId: string;
      duplicate: false;
      status: "escalated";
      escalated: boolean;
      sentAt: string;
      recorded: boolean;
      message: { role: "merchant"; source: "inbox"; content: string; timestamp: string };
    };

/**
 * What a successful send says, or null for the plain case.
 *
 * ★SAYS WHAT REALLY HAPPENED TO THE REPLY (SA-12). `recorded: false` is not "slow to appear": the message reached the shopper and the write
 * into this conversation did not land, so it may never show here, and sending it again would reach them twice. A website chat has no carrier:
 * its reply is "saved", and a repeat was "already saved", never "sent".
 */
export function replySuccessNote(r: ReplyResult, channel: "whatsapp" | "storefront" | "messenger" | "instagram" | "x" = "whatsapp"): string | null {
  if (r.duplicate) {
    return channel === "storefront" ? "This reply was already saved to the chat, so it was not added again." : "This reply had already been sent, so it was not sent again.";
  }
  if (!r.recorded) {
    return channel === "storefront"
      ? "This reply may not have been saved to the chat. Check the chat before sending it again."
      : "Sent to the shopper, but we could not save it in this conversation, so it may not show here. Don’t send it again.";
  }
  return null;
}

/** The toast for a plain send, naming the channel the reply went out on. */
export function sentToast(channel: "whatsapp" | "storefront" | "messenger" | "instagram" | "x"): string {
  if (channel === "storefront") return "Reply saved to the chat.";
  return `Sent to the shopper on ${channel === "x" ? "X" : channel === "instagram" ? "Instagram" : channel === "messenger" ? "Messenger" : "WhatsApp"}.`;
}

// ── handing a conversation back with words still in the box (SA-12) ──────────────────────────────────────────────────

export const RESUME_DRAFT_TITLE = "Hand back with a reply unsent?";
export const RESUME_DRAFT_BODY =
  "You have a reply written that has not been sent. If you hand this conversation back now, the assistant carries on and your draft will not be sent.";
/** The same warning where no assistant may be promised: a WhatsApp chat while "Order messages only" is on, or not yet known to be off. */
export const RESUME_DRAFT_BODY_NO_ASSISTANT = "You have a reply written that has not been sent. If you hand this conversation back now, your draft will not be sent.";
export const RESUME_DRAFT_KEEP = "Keep writing";
export const RESUME_DRAFT_CONFIRM = "Hand back anyway";

/** What a person is told once a conversation is handed back. `assistantReplies` is false on WhatsApp unless "Order messages only" is known to be off. */
export function handBackToast(assistantReplies: boolean): string {
  return assistantReplies ? "Handed back — the assistant will reply again." : "Handed back.";
}

/** Whether handing back would walk away from words the person wrote: a draft with anything but whitespace in it, or one being sent. */
export function draftAtRisk(mem: { text: string; pending?: boolean } | null | undefined): boolean {
  return Boolean(mem && (mem.pending || mem.text.trim().length > 0));
}

// ── Templates ────────────────────────────────────────────────────────

export interface StudioTemplate {
  _id: string;
  name: string;
  language: string;
  category: "MARKETING" | "UTILITY" | "AUTHENTICATION" | string;
  status: string;
  components?: {
    header?: { format?: string; text?: string };
    body?: { text?: string };
    footer?: { text?: string };
    buttons?: Array<{ type?: string; url?: string }>;
  };
}

export type TemplatePlan =
  | { ok: true; headerCount: number; bodyCount: number }
  | { ok: false; reason: string };

const PLACEHOLDER = /\{\{(\d+)\}\}/g;

/** Positional `{{1}}..{{n}}`, or null when gapped or named (the api's `positions`). */
function positions(text: string): number | null {
  const seen = new Set<number>();
  for (const m of text.matchAll(PLACEHOLDER)) seen.add(Number(m[1]));
  const n = seen.size;
  for (let i = 1; i <= n; i++) if (!seen.has(i)) return null;
  if (/\{\{/.test(text.replace(PLACEHOLDER, ""))) return null;
  return n;
}

/**
 * Whether the Inbox can send a template, by the api's own rules
 * (`planInboxTemplate`), so the picker does not offer one that is refused.
 * The api still decides; this only keeps a known refusal off the list.
 */
export function inboxTemplatePlan(t: StudioTemplate): TemplatePlan {
  if (t.category === "AUTHENTICATION") return { ok: false, reason: "Verification-code templates can't be sent from the Inbox." };
  const cmp = t.components ?? {};
  const body = cmp.body?.text;
  if (!body) return { ok: false, reason: "This template has no body to send." };
  const headerFormat = cmp.header ? String(cmp.header.format ?? "TEXT") : null;
  if (headerFormat !== null && headerFormat !== "TEXT") {
    return { ok: false, reason: "Templates with an image, video or document header can't be sent from the Inbox yet." };
  }
  if ((cmp.buttons ?? []).some((b) => typeof b.url === "string" && b.url.includes("{{"))) {
    return { ok: false, reason: "Templates with a personalised link button can't be sent from the Inbox yet." };
  }
  const headerCount = positions(headerFormat === "TEXT" ? (cmp.header?.text ?? "") : "");
  const bodyCount = positions(body);
  if (headerCount === null || bodyCount === null) {
    return { ok: false, reason: "This template uses named parameters, which the Inbox can't fill in yet." };
  }
  // ★The api's own caps (`zHumanReplyTemplateBody`, review R1): more values
  //  than this are refused as a VALIDATION_ERROR.
  if (headerCount > TEMPLATE_HEADER_VALUES_MAX || bodyCount > TEMPLATE_BODY_VALUES_MAX) {
    return { ok: false, reason: "This template has more values than the Inbox can send." };
  }
  return { ok: true, headerCount, bodyCount };
}

/** The approved templates, sendable ones first, in the list's own order. */
export function pickableTemplates(list: StudioTemplate[] | undefined): {
  sendable: Array<{ template: StudioTemplate; headerCount: number; bodyCount: number }>;
  unsendable: number;
} {
  const sendable: Array<{ template: StudioTemplate; headerCount: number; bodyCount: number }> = [];
  let unsendable = 0;
  for (const t of list ?? []) {
    if (t.status !== "approved") continue;
    const plan = inboxTemplatePlan(t);
    if (plan.ok) sendable.push({ template: t, headerCount: plan.headerCount, bodyCount: plan.bodyCount });
    else unsendable += 1;
  }
  return { sendable, unsendable };
}

/** A template send's payload: values only where the copy has some. */
export function templatePayload(templateId: string, header: string[], body: string[]): ReplyPayload {
  return {
    kind: "template",
    templateId,
    ...(header.length || body.length
      ? { params: { ...(header.length ? { header } : {}), ...(body.length ? { body } : {}) } }
      : {}),
  };
}

/** Whether the list may be missing older templates (the api's cap). */
export function templateListTruncated(list: StudioTemplate[] | undefined): boolean {
  return (list?.length ?? 0) >= STUDIO_LIST_CAP;
}

/** The copy as the shopper will read it, values filled in (the api's `content`). */
export function templatePreview(t: StudioTemplate, header: string[], body: string[]): string {
  const fill = (text: string, values: string[]) =>
    text.replace(PLACEHOLDER, (_m, i: string) => values[Number(i) - 1] || `{{${i}}}`);
  const cmp = t.components ?? {};
  const h = cmp.header && String(cmp.header.format ?? "TEXT") === "TEXT" ? (cmp.header.text ?? "") : "";
  return [fill(h, header), fill(cmp.body?.text ?? "", body), cmp.footer?.text ?? ""].filter(Boolean).join("\n\n");
}

/** The api's bound on a filled-in template (`INBOX_TEMPLATE_MAX_CONTENT`). */
export const TEMPLATE_CONTENT_MAX = 4096;

/** Why the filled-in template is too long, or null. ★The api refuses it as
 *  TEMPLATE_PARAMS after the click (review R2); the preview already knows. */
export function templateContentProblem(preview: string): string | null {
  return preview.length > TEMPLATE_CONTENT_MAX
    ? `With these values the message is ${preview.length.toLocaleString("en-US")} characters; the most is ${TEMPLATE_CONTENT_MAX.toLocaleString("en-US")}.`
    : null;
}

/** Why a template value is not sendable yet, or null when it is. */
export function templateValueProblem(v: string): string | null {
  if (!v.trim()) return "Fill this in.";
  if (/[\n\t]/.test(v)) return "A value can't contain a line break or a tab.";
  // ★Meta's own rule (error 132018), which the api does not check (review
  //  R3): it refuses the value, the api answers SEND_FAILED, and the person is
  //  told to check for a message that cannot exist.
  if (/ {5,}/.test(v)) return "A value can't contain more than four spaces in a row.";
  if (v.length > TEMPLATE_VALUE_MAX) return `At most ${TEMPLATE_VALUE_MAX.toLocaleString("en-US")} characters.`;
  return null;
}

/** Why the text cannot be sent yet, or null when it can. */
export function textProblem(text: string, max: number = REPLY_TEXT_MAX): string | null {
  const t = text.trim();
  if (!t) return "Write a reply first.";
  if (t.length > max) return `At most ${max.toLocaleString("en-US")} characters (this is ${t.length.toLocaleString("en-US")}).`;
  return null;
}

// ── Polling and Resume ───────────────────────────────────────────────

/**
 * How often the open thread is re-read: every 5s while a person holds it, and
 * at the list's 30s otherwise. ★NOT NEVER (review R1): the list's poll does
 * not refresh this query, so a colleague's Take over on an open active thread
 * never reached this pane, and nor did the shopper's new messages.
 */
export function threadPollInterval(status: string | undefined): number | false {
  if (status === undefined) return false;
  return status === "escalated" ? THREAD_POLL_MS : THREAD_IDLE_POLL_MS;
}

/**
 * The body a Resume sends.
 *
 * ★WA T2 follow-up: a Resume from a stale view could release a takeover made
 * after it was rendered. The fix is a compare-and-set on the `statusVersion`
 * the view rendered with: since api#1530 the thread read always returns it
 * (0 for a thread no CAS has touched, which must be sent, not dropped) and
 * Resume compares against it. A read without one (an api from before #1530)
 * sends no body, which the api reads as "the version at the click".
 */
export function resumeBody(thread: { statusVersion?: unknown } | null | undefined): { statusVersion: number } | undefined {
  const v = thread?.statusVersion;
  return typeof v === "number" && Number.isInteger(v) ? { statusVersion: v } : undefined;
}

/**
 * What a refused Resume ("hand back") or Take over says.
 *
 * ★A STALE VIEW'S 409 `STATUS_CHANGED` IS SHOWN IN THE API'S OWN WORDS
 * (api#1530: "taken over after you last loaded it, so it is still with a team
 * member"), because it names what happened and that nothing was changed. The
 * thread is re-read after either action (`useWaResume`, `useWaHandoff`), so
 * the pane catches up and a second click is judged against the latest
 * version, not the same 409. ★The fallback does not claim the re-read has
 * landed (review R2): it may be paused offline.
 *
 * ★NO ANSWER IS NOT A REFUSAL (review R2). A lost connection or an unreadable
 * answer may have changed the status, so it says so rather than showing the
 * browser's "Failed to fetch".
 */
export function statusErrorMessage(err: unknown, action: "hand back" | "take over"): string {
  if (err instanceof ApiError && err.code !== "PARSE_ERROR") {
    return err.code === "STATUS_CHANGED"
      ? serverMessage(err, "This conversation changed after you last loaded it, so it was left as it is. Check where it stands before trying again.")
      : serverMessage(err, `Couldn't ${action}`);
  }
  return `We couldn't confirm whether the ${action === "hand back" ? "hand-back" : "take-over"} went through. Check this conversation's status before trying again.`;
}

// ── The composer's memory ────────────────────────────────────────────

export interface ComposerMemory {
  text: string;
  attempt: Attempt | null;
  error: ReplyErrorCopy | null;
  note: string | null;
  templateId: string | null;
  header: string[];
  body: string[];
  /** A send is in flight for this thread (it may have been started by a
   *  composer that has since unmounted). */
  pending: boolean;
  /** The `replyWindowEndsAt` the api called closed (`replyWindow`). */
  closedFor: string | null;
  /** INBOX: "Teach the assistant this answer?", offered once after the first reply to a thread the assistant handed over; null once saved or dismissed. */
  teach: TeachOffer | null;
}

export const EMPTY_MEMORY: ComposerMemory = {
  text: "",
  attempt: null,
  error: null,
  note: null,
  templateId: null,
  header: [],
  body: [],
  pending: false,
  closedFor: null,
  teach: null,
};

export interface ComposerStore {
  get(threadId: string): ComposerMemory;
  update(threadId: string, patch: Partial<ComposerMemory> | ((cur: ComposerMemory) => Partial<ComposerMemory>)): void;
  subscribe(listener: () => void): () => void;
}

/**
 * Per-thread drafts, keys and warnings for the page's life.
 *
 * ★A STORE, NOT COMPONENT STATE (review R1). A send that settles after its
 * composer unmounted (the person opened another thread meanwhile) must still
 * land: an "unknown outcome" warning lost there is a resend with no warning,
 * and a success lost there leaves the sent words in the box. Writes go to the
 * store whether or not anything is mounted, and a mounted composer subscribes.
 */
export function createComposerStore(): ComposerStore {
  const map = new Map<string, ComposerMemory>();
  const listeners = new Set<() => void>();
  const get = (id: string) => map.get(id) ?? EMPTY_MEMORY;
  return {
    get,
    update(id, patch) {
      const cur = get(id);
      map.set(id, { ...cur, ...(typeof patch === "function" ? patch(cur) : patch) });
      for (const l of listeners) l();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/**
 * What a successful send clears: the box only if it still holds the words that
 * were sent. ★Typing a follow-up while the first one was in flight must not be
 * wiped by its success (review R1).
 */
export function clearAfterSend(cur: ComposerMemory, sentSig: string): Partial<ComposerMemory> {
  if (replySignature({ kind: "text", text: cur.text }) === sentSig) return { text: "" };
  if (cur.templateId && replySignature(templatePayload(cur.templateId, cur.header, cur.body)) === sentSig) {
    return { templateId: null, header: [], body: [] };
  }
  return {};
}

// ── INBOX: a reason whenever the reply box cannot show ───────────────────────────────────────────────────────────────

export const THREAD_LOAD_ERROR = "Couldn't load this chat, so you can't reply yet";
export const THREAD_PAUSED = "Waiting for a connection, so you can't reply yet.";

export type ThreadGate = { kind: "ready" } | { kind: "loading" } | { kind: "paused"; reason: string } | { kind: "error"; reason: string };

/**
 * What stands where the reply box goes for an open WhatsApp-mount thread.
 *
 * ★EVERY CASE THAT HIDES THE BOX SAYS WHY. The box used to be drawn only when the thread had loaded AND its id matched the one selected;
 * anything else drew nothing, so a failed read looked like a viewer role or a closed window. A thread that loaded is "ready" even when a
 * later refresh failed (the words on screen are still the thread's); an answer for a different id is never trusted (an error).
 */
export function threadGate(args: { selected: string; thread: { threadId: string } | null | undefined; isError: boolean; paused: boolean; fetching?: boolean }): ThreadGate {
  if (args.thread && args.thread.threadId === args.selected) return { kind: "ready" };
  // an answer for another id is an error, unless a read is still on its way (then it is the old thread passing, not a failure)
  if (args.isError || (args.thread && !args.fetching)) return { kind: "error", reason: THREAD_LOAD_ERROR };
  if (args.paused) return { kind: "paused", reason: THREAD_PAUSED };
  return { kind: "loading" };
}

/**
 * Whether a visible Take over stands next to the composer: a WhatsApp chat the assistant still holds (`active`), an editor who may take it,
 * a number a reply can be sent from, and a settings answer that the assistant replies on WhatsApp (otherwise no assistant is answering, and
 * "the assistant is answering this chat" would be untrue). ★A thread already with a person has Hand back instead, never both.
 */
export function takeOverOffered(args: {
  status: string;
  channel: string;
  role: string | null | undefined;
  numberState: "current" | "old" | "unknown";
  assistantReplies: boolean;
}): boolean {
  return args.channel === "whatsapp" && args.status === "active" && canReply(args.role) && args.numberState !== "old" && args.assistantReplies;
}

// ── INBOX: "With a person since ..." ─────────────────────────────────────────────────────────────────────────────────

/** "10:32" for today, "14 Dec, 10:32" for another day, in the viewer's own zone. */
export function sinceLabel(iso: string | null | undefined, now: number): string | null {
  const t = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(t)) return null;
  const d = new Date(t);
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  if (d.toDateString() === new Date(now).toDateString()) return time;
  return `${d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}, ${time}`;
}

/**
 * The banner above the reply box while a WhatsApp thread is with a person; null otherwise.
 *
 * ★NAMES WHO ONLY WHEN THE API DID. `escalatedBy` is the team member who took the thread over; it is null when the assistant handed
 * it over (nobody has picked it up), and the sentence says so instead of inventing a name. The signed-in person is "You".
 */
export function withPersonBanner(
  t: { status: string; escalatedAt?: string | null; escalatedBy?: string | null },
  ctx: { currentUserId: string | null; memberName: (userId: string) => string | null; now: number },
): string | null {
  if (t.status !== "escalated") return null;
  const since = sinceLabel(t.escalatedAt, ctx.now);
  const head = since ? `With a person since ${since}.` : "With a person.";
  const silent = "so the assistant stays silent until someone hands it back.";
  // ★ONLY AN EXPLICIT null IS THE ASSISTANT: a field the api did not send (an older deploy) must not blame it for a person's take-over
  if (t.escalatedBy === undefined) return `${head} The assistant stays silent until someone hands it back.`;
  if (t.escalatedBy === null) return `${head} The assistant handed this chat to your team, ${silent}`;
  const who = ctx.currentUserId && t.escalatedBy === ctx.currentUserId ? "You" : (ctx.memberName(t.escalatedBy) ?? "A team member");
  return `${head} ${who} took over, ${silent}`;
}

/** The longest hand-over note drawn above the reply box (the Shopify app's own limit). */
const HANDOVER_NOTE_MAX = 300;

/**
 * What the shopper needs, as the assistant noted it when it handed the chat over; null when there is no note or the chat is not with the
 * team. ★The api already leaves out a note from an earlier hand-over, so this does not compare times again.
 */
export function handOverNoteText(t: { status: string; handOverNote?: { text: string; at: string | null } | null } | null | undefined): string | null {
  if (t?.status !== "escalated") return null;
  const text = (t.handOverNote?.text ?? "").replace(/\s+/g, " ").trim();
  if (!text) return null;
  return text.length > HANDOVER_NOTE_MAX ? `${text.slice(0, HANDOVER_NOTE_MAX - 1).trimEnd()}…` : text;
}

// ── INBOX: "Teach the assistant this answer?" ────────────────────────────────────────────────────────────────────────

/** The knowledge route's own bounds (`zCreateEntry`: title 256, content 8192). */
export const KB_TITLE_MAX = 256;
export const KB_CONTENT_MAX = 8192;

export interface TeachOffer {
  /** Changes with every offer, so an edited card starts again on a new reply. */
  key: string;
  question: string;
  answer: string;
}

interface TeachThread {
  status: string;
  needsYou?: boolean;
  handOverNote?: { text: string; at: string | null } | null;
  messages: Array<{ role: string; content: string; timestamp: string | null }>;
}

/**
 * Whether a person's reply now is the first answer to a hand-over: the assistant handed the thread over and no person has written since.
 * ★`needsYou` is the api's own "handed over and nobody has picked it up"; a hand-over note with no team line after it covers a person who
 * pressed Take over first. A second reply is neither, so it is never offered again.
 */
export function handedOverAwaitingReply(t: TeachThread): boolean {
  if (t.needsYou) return true;
  const at = t.handOverNote?.at ? Date.parse(t.handOverNote.at) : NaN;
  if (t.status !== "escalated" || !Number.isFinite(at)) return false;
  return !t.messages.some((m) => m.role === "merchant" && m.timestamp !== null && Date.parse(m.timestamp) > at);
}

/** The customer's last written message, trimmed to what the knowledge title takes. Empty when they sent only media. */
export function lastCustomerQuestion(messages: ReadonlyArray<{ role: string; content: string }>): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]!;
    if (m.role !== "user") continue;
    const text = m.content.trim().replace(/\s+/g, " ");
    if (!text) continue;
    return text.length > KB_TITLE_MAX ? `${text.slice(0, KB_TITLE_MAX - 1).trimEnd()}…` : text;
  }
  return "";
}

/** The offer after a text reply was sent, or null when none is due. A repeat of an earlier send (`duplicate`) is not a new reply. */
export function teachOfferFor(args: { thread: TeachThread; sentText: string; duplicate: boolean; key: string }): TeachOffer | null {
  if (args.duplicate || !handedOverAwaitingReply(args.thread)) return null;
  const answer = args.sentText.trim();
  if (!answer) return null;
  return { key: args.key, question: lastCustomerQuestion(args.thread.messages), answer: answer.slice(0, KB_CONTENT_MAX) };
}

/** What "Save to Knowledge" sends (`POST /v1/kb/entries`: the question is the entry's title, the answer its content), or why it cannot yet. */
export function teachPayload(question: string, answer: string): { ok: true; payload: { title: string; content: string; tags: string[]; channels: string[] } } | { ok: false; problem: string } {
  const title = question.trim();
  const content = answer.trim();
  if (!title) return { ok: false, problem: "Write the customer's question first." };
  if (!content) return { ok: false, problem: "Write the answer first." };
  if (title.length > KB_TITLE_MAX) return { ok: false, problem: `The question can be at most ${KB_TITLE_MAX} characters (this is ${title.length}).` };
  if (content.length > KB_CONTENT_MAX) return { ok: false, problem: `The answer can be at most ${KB_CONTENT_MAX.toLocaleString("en-US")} characters.` };
  // no tags and no channel limit: the entry answers on every channel, as one written on the Knowledge page with none chosen
  return { ok: true, payload: { title, content, tags: [], channels: [] } };
}
