import { api } from "@/lib/api";

/**
 * `/v1/control-plane` — who at this business may command Peakhour, which of
 * them hears about what, and how they want to be spoken to.
 *
 * ── ★★THIS IS FLOW A, AND IT IS NOT THE WHATSAPP ALREADY IN THIS REPO ─────
 *
 * `dashboard/content/whatsapp` and `hooks/use-wa-conversations` are **Flow B**:
 * the merchant talking to their own shoppers, from the merchant's own WABA.
 * ⚠️This is the other plane — **Peakhour** talking to the **merchant**, from
 * Peakhour's number — and the two must not be joined up in the client any more
 * than they are on the server. A control that mixed them would let a merchant
 * route their shoppers' messages to a teammate's personal number.
 *
 * ★The api is PR-1.6a (api#1187). The page is PR-1.6b. They shipped apart
 * because §02's brief was tabled as b2c-only and **nothing anywhere read or
 * wrote `plt_routing`** — the fourth time this programme has found a row
 * needing a sibling nobody scoped.
 */

// ── Contacts ──────────────────────────────────────────────────────────────

/** `plt_merchant_contacts.status`. ★`verified` IS THE PERMISSION — there is no
 *  separate role field, and nothing else grants authority to a number. */
export type ContactStatus = "pending" | "verified" | "revoked";

/** How plainly this person wants to be written to. Inferred from how they
 *  write to us, sticky, and overridable here. */
export type ContactRegister = "formal" | "casual";

export interface QuietHours {
  /** 24-hour `HH:MM`. */
  start: string;
  end: string;
  /**
   * ★★AN IANA ZONE, REQUIRED, BECAUSE THE OTHER TWO ARE MEANINGLESS WITHOUT
   * IT. "Do not message me between 22:00 and 07:00" is a different instruction
   * in Mumbai and in London. 🚫It is deliberately NOT defaulted to the
   * business's zone: a merchant setting quiet hours for a teammate abroad
   * would then set them in the wrong day.
   */
  tz: string;
}

export interface MerchantContact {
  id: string;
  /** E.164 digits, no leading `+` — the form Meta uses. */
  waId: string;
  userId: string;
  status: ContactStatus;
  verifiedAt: string | null;
  revokedAt: string | null;
  locale: string | null;
  register: ContactRegister | null;
  quietHours: QuietHours | null;
  /** §02 renders "Waiting for code · 4:12 left" from this pair. */
  codeExpiresAt: string | null;
  codeSentAt: string | null;
}

// ── Routing ───────────────────────────────────────────────────────────────

/** The closed set `plt_routing` declares. ★A new channel implies new code —
 *  there is no notification about a surface Peakhour cannot see. */
export type RoutingChannel =
  | "shopify"
  | "woocommerce"
  | "wordpress"
  | "linkedin"
  | "whatsapp";

/** One row of `cfg_notification_domains` at `{status: "active"}`.
 *
 *  ⚠️★★NOT A LIST TO HARD-CODE. §02 drew five domains and was stale within a
 *  day of migration 279 seeding a sixth (`insights`), because `weekly_digest`
 *  fitted none of the original five. **A page that hard-codes the set is wrong
 *  the first time ops seed another** — and ops seeding another needs no deploy,
 *  which is the whole reason the registry is a collection. */
export interface NotificationDomain {
  key: string;
  displayName: string;
  description: string | null;
  sortOrder: number;
}

export interface RoutingAssignment {
  id: string;
  /** ★EXACTLY ONE IS NON-NULL — the collection's whole shape. Both keys are
   *  always present so the page reads the axis rather than inferring it from
   *  which property happens to exist. */
  domain: string | null;
  channel: string | null;
  assignee: {
    userId: string;
    /** `null`, not "Unknown" — a name we could not resolve and a person with
     *  no name on file are the same to a renderer and different to whoever has
     *  to fix it. */
    name: string | null;
    email: string | null;
  };
}

export interface RoutingMatrix {
  byDomain: RoutingAssignment[];
  byChannel: RoutingAssignment[];
  /**
   * ⚠️★★ROWS CARRYING BOTH AXES, OR NEITHER — returned rather than hidden.
   * "Exactly one axis" is cross-field, so `$jsonSchema` cannot express it and
   * the emitted validator does not. The resolver makes such a row INERT (both
   * its lookups exclude the other axis), so the cell behaves as unassigned and
   * falls to the Owner. **A merchant who configured it sees it doing nothing,
   * and a page that omitted it would give them nothing to click.**
   */
  malformed: RoutingAssignment[];
}

/**
 * The body `PUT /routing` accepts — a discriminated union, `.strict()` on both
 * branches.
 *
 * 🚫★A `RoutingAssignment` IS NOT ONE OF THESE. It carries `id` and an
 * `assignee` object; the write takes `assigneeUserId` and no id at all. ★What
 * round-trips is the AXIS PAIR: `null` is accepted as absent precisely so a
 * page can hand back the axis it was given without inspecting which key exists.
 */
export type RoutingAssignmentInput =
  | { domain: string; channel?: null; assigneeUserId: string }
  | { domain?: null; channel: RoutingChannel; assigneeUserId: string };

// ── Activity — §07's second tab ───────────────────────────────────────────

/**
 * One line of `plt_activity`, as `GET /control-plane/activity` returns it.
 *
 * 🚫★★TWO FIELDS OF THE DOCUMENT ARE NOT HERE AND CANNOT BE ASKED FOR. The api
 * omits `threadId` and `msgId` **by PROJECTION rather than by its shaper**:
 * `threadId` is `whatsapp:<phoneNumberId>:<number>` and contains a whole phone
 * number, and `msgId` holds a hash of a `wamid`, which decodes to one. ★Neither
 * answers a question §07 asks, and there is nothing for this client to leave
 * out because the values never reach the process.
 */
export interface ActivityRow {
  id: string;
  /** ISO. ★META's stamp, not ours — when it happened, not when it was written. */
  occurredAt: string;
  /** `plt_activity.outcome`. See `control-plane-activity.ts` for the copy. */
  outcome: string;
  /** A `cfg_notification_domains` key, or null. ★Resolve it through
   *  `GET /domains` — never through a list in this repo. */
  domain: string | null;
  /** The normalised trigger — `"LAUNCH"`, `"STOP"`. */
  command: string | null;
  /** The router's handler slug. ⚠️Absence means the command did not RUN, not
   *  that the router was skipped. */
  action: string | null;
  /**
   * The teammate who sent it, when one could be named.
   *
   * ★★EXACTLY ONE OF `actor` AND `actorMasked` IS NON-NULL — the collection's
   * own invariant, installed in its validator. `name` and `email` are BOTH null
   * when the account no longer exists, and the line still belongs on the page.
   */
  actor: { userId: string; name: string | null; email: string | null } | null;
  /**
   * The sender as a mask, when no verified person could be named —
   * `"+9198XXXXXX07"`.
   *
   * ★★MASKED AT WRITE TIME AND NEVER STORED WHOLE. An unverified sender's
   * number is a third party's PII on a merchant's screen, so *"a field that
   * cannot leak is better than a field that must not"*.
   */
  actorMasked: string | null;
  /** `true`, or null. ★NULL MEANS "NEEDED NO CONFIRMATION", not "was not
   *  confirmed" — the collection stores `true` or nothing, never `false`. */
  confirmed: true | null;
  /** ⚠️★NULL MEANS THE EVENT CONCERNED NO SINGLE BUSINESS, and such rows appear
   *  on every business of the org. The page must say so rather than attribute
   *  it to whichever tab is open. */
  businessId: string | null;
}

/**
 * One page of the ledger, and the cursor for the next.
 *
 * ⚠️★★THE CURSOR IS COMPOUND AND ITS HALVES TRAVEL TOGETHER. `occurredAt` is
 * Meta's timestamp in **whole seconds**, so two commands in one second share an
 * instant — and a cursor on the instant alone puts the second of them on NO
 * page. The api refuses one half without the other for that reason: **half a
 * cursor is worse than none, because it looks like it works.**
 */
/** The api's filter chips (`ACTIVITY_GROUPS` there holds the outcomes of each). */
export type ActivityGroup = "changes" | "waiting" | "refused";

export interface ActivityPage {
  rows: ActivityRow[];
  /** ISO, or null when this is the last page. */
  nextBefore: string | null;
  nextBeforeId: string | null;
}

/** The pair, or null for the first page. ★ONE TYPE so a caller cannot hold one
 *  half of it. */
export type ActivityCursor = { before: string; beforeId: string };

/** Business-scoped by the session, like the matrix. ★No role gate: the
 *  assignee who was refused is exactly who needs to see the refusal. */
export async function getActivity(
  cursor: ActivityCursor | null,
  limit?: number,
  /** A person's user id, or `unknown` for the refused senders. Owner and admin only, except one's own id. */
  person?: string | null,
  /** One filter chip: changes made, waiting for you, or refused. Omit for everything. */
  group?: ActivityGroup | null,
): Promise<ActivityPage> {
  const qs = new URLSearchParams();
  if (person) qs.set("person", person);
  if (group) qs.set("group", group);
  if (cursor) {
    qs.set("before", cursor.before);
    qs.set("beforeId", cursor.beforeId);
  }
  if (limit) qs.set("limit", String(limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return api.get<ActivityPage>(`/v1/control-plane/activity${suffix}`);
}

// ── Conversation (WA M6) ──────────────────────────────────────────────────

/**
 * One line of the signed-in user's own WhatsApp conversation with Peakhour
 * (`GET /v1/control-plane/conversation`, api#1529). The payload carries no
 * number and no thread id.
 */
export interface ConversationMessage {
  sender: "merchant" | "peakhour";
  /** 1..10000 characters. */
  text: string;
  /** ISO. */
  sentAt: string;
  /** Titles of the reply buttons this line was sent with, when it was a button send. */
  buttons?: string[];
  /** True when this merchant line is a tap on one of those buttons. */
  tapped?: true;
}

/**
 * One verified person of this business, as `GET /conversation/people` lists
 * them. ★An owner or admin gets everyone; every other role gets only themself.
 * The number is masked.
 */
export interface WhatsAppPerson {
  /** Pass to `getConversation` to read this person's chat. */
  contactId: string;
  userId: string;
  name: string | null;
  role: string | null;
  maskedNumber: string | null;
  verifiedAt: string | null;
  /** ISO of the newest message, or null when they have none. */
  lastMessageAt: string | null;
  isSelf: boolean;
}

export interface WhatsAppPeople {
  /** Most recent chat first. */
  people: WhatsAppPerson[];
  /** The business's clock (IANA), or null when it has none. */
  timeZone: string | null;
  /** The number Peakhour messages from, as displayed (`+91 99200 34300`); absent or null when the api cannot read it. */
  platformNumber?: string | null;
}

export async function getWhatsAppPeople(): Promise<WhatsAppPeople> {
  return api.get<WhatsAppPeople>("/v1/control-plane/conversation/people");
}

/**
 * One page, OLDEST FIRST. `nextCursor` fetches the page of OLDER messages and
 * is null when there are none; `newerCursor` fetches the page of NEWER ones and
 * is null when the page reaches the newest (owner answer 2026-10-21, item 20).
 * Their format belongs to the api, so the client only hands them back.
 */
export interface ConversationPage {
  messages: ConversationMessage[];
  nextCursor: string | null;
  /** Optional only for an api from before item 20, which sends none. */
  newerCursor?: string | null;
}

/**
 * Which page to read. The api takes exactly one way of choosing (a 400
 * otherwise):
 * - `window`: the newest messages with `sentAt >= since` (ISO instant), where
 *   the tab opens: the last 3 days;
 * - `older`: the page before a `nextCursor`.
 */
export type ConversationPageParam =
  | { kind: "latest" }
  | { kind: "window"; since: string }
  | { kind: "older"; cursor: string };

/**
 * The caller's own conversation on the current business. The api's query is
 * strict (an unknown parameter is a 400), so this sends the one way of choosing
 * the page and nothing else: no limit (the api's default of 50 is the page
 * size) and no cache-buster.
 */
export async function getConversation(
  param: ConversationPageParam,
  /** Whose chat (an owner or admin may name anyone verified here); omit for the caller's own. */
  contactId?: string | null,
  /** Search: only lines whose text contains this (the api matches case-insensitively). */
  q?: string | null,
): Promise<ConversationPage> {
  const params: Record<string, string> = {
    ...(param.kind === "older" ? { cursor: param.cursor } : param.kind === "window" ? { since: param.since } : {}),
    ...(contactId ? { contactId } : {}),
    ...(q ? { q } : {}),
  };
  return api.get<ConversationPage>("/v1/control-plane/conversation", params);
}

// ── Calls ─────────────────────────────────────────────────────────────────

/** ★NOT business-scoped, and the api agrees: the registry is global. This
 *  resolves for an org that has not made a business yet. */
export async function getNotificationDomains(): Promise<NotificationDomain[]> {
  const r = await api.get<{ domains: NotificationDomain[] }>(
    "/v1/control-plane/domains",
  );
  return r.domains;
}

export async function getRoutingMatrix(): Promise<RoutingMatrix> {
  return api.get<RoutingMatrix>("/v1/control-plane/routing");
}

/** Owner/Admin. Upserts on the CELL, so re-assigning replaces rather than adds. */
export async function putRoutingAssignment(
  input: RoutingAssignmentInput,
): Promise<{ assignment: RoutingAssignment }> {
  return api.put<{ assignment: RoutingAssignment }>(
    "/v1/control-plane/routing",
    input,
  );
}

/** Owner/Admin. ★A HARD DELETE — an assignment is a live instruction, and an
 *  unassigned cell is a real, meaningful state (it falls to the Owner), not a
 *  gap where a tombstone should sit. */
export async function deleteRoutingAssignment(id: string): Promise<void> {
  await api.delete<{ id: string }>(`/v1/control-plane/routing/${id}`);
}

export async function getMerchantContacts(): Promise<MerchantContact[]> {
  const r = await api.get<{ contacts: MerchantContact[] }>(
    "/v1/control-plane/contacts",
  );
  return r.contacts;
}

/** Owner/Admin. Registers a number AND sends its first code.
 *
 *  ★`userId` DEFAULTS TO THE CALLER, which is the ordinary case — an Owner
 *  registering their own number. Pass it to register somebody else's, which is
 *  the case that needs the Owner/Admin role in the first place. */
export async function registerContact(input: {
  waId: string;
  userId?: string;
}): Promise<{ id: string; waId: string; expiresAt: string }> {
  return api.post<{ id: string; waId: string; expiresAt: string }>(
    "/v1/control-plane/contacts",
    input,
  );
}

/** Owner/Admin. Throttled per row AND per number — both answer 429. */
export async function resendContactCode(
  id: string,
): Promise<{ id: string; expiresAt: string }> {
  return api.post<{ id: string; expiresAt: string }>(
    `/v1/control-plane/contacts/${id}/resend`,
    {},
  );
}

/**
 * ⚠️★★THE CONTACT'S OWN ACTION AND NOBODY ELSE'S. An Owner entering somebody
 * else's code gets 403 `NOT_YOUR_NUMBER`, deliberately: the row asserts
 * `waId → userId`, and an authenticated submit is what proves BOTH halves — the
 * session says which user, the code says which number. **So the person who can
 * finish a pending row is usually not the person looking at the screen.**
 */
export async function verifyContact(
  id: string,
  code: string,
): Promise<{ id: string; status: string }> {
  return api.post<{ id: string; status: string }>(
    `/v1/control-plane/contacts/${id}/verify`,
    { code },
  );
}

/** Owner/Admin. ★Revoking also kills any live code — a pending row's code
 *  would otherwise outlive the authority it was issued under. */
export async function revokeContact(
  id: string,
): Promise<{ id: string; status: string }> {
  return api.post<{ id: string; status: string }>(
    `/v1/control-plane/contacts/${id}/revoke`,
    {},
  );
}

/**
 * Locale, register and quiet hours.
 *
 * ★★DELIBERATELY NOT Owner/Admin-ONLY. Registering a number is an assertion
 * about somebody else's identity; **the language a person reads and the hours
 * they will not take a message are assertions about themselves.** So the api
 * takes the contact's own action, plus Owner/Admin who administer the team.
 * 🚫An Owner/Admin-only rule would mean an Editor could not set their own quiet
 * hours, on the page whose entire subject is who hears what and when.
 *
 * ★`null` clears a field; omitting it leaves it alone. The two are different
 * requests and the api treats them as such (`$unset` versus untouched).
 */
export async function patchContactPreferences(
  id: string,
  patch: {
    locale?: string | null;
    register?: ContactRegister | null;
    quietHours?: QuietHours | null;
  },
): Promise<{ contact: MerchantContact }> {
  return api.patch<{ contact: MerchantContact }>(
    `/v1/control-plane/contacts/${id}`,
    patch,
  );
}
