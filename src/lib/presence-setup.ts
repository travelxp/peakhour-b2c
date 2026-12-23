import { formatInBusinessZone } from "@/lib/zoned-format";
/**
 * The not-on-the-network-yet path of Presence, as data and words (pure: no React, no network). The api (`/v1/presence/setup`) decides what a network
 * offers and where the setup stands; this file only turns that answer into what a screen draws.
 * ★NO NETWORK IS NAMED HERE: the network's name arrives as `label`, and a step the network does not offer is absent from `steps`.
 */

export interface SetupSteps { find: boolean; draft: boolean; create: boolean; verification: boolean }

export interface SetupHit { ref: string; name: string; address: string; category?: string }

export interface SetupDraftView {
  name: string;
  category: { id: string; label: string } | null;
  categoryHint: string | null;
  serviceAreaOnly: boolean;
  serviceAreas: string[];
  /** Null for a delivery-only business: the api does not send an address it will not use. */
  address: { line1?: string; line2?: string; city?: string; region?: string; country?: string; postalCode?: string } | null;
  phone: string | null;
  website: string | null;
  description: string | null;
  regularHours: Array<{ day: string; open: string; close: string }>;
  mediaIds: string[];
  seededFrom: string[];
  confirmedAt: string | null;
  issues: Array<{ field: string; message: string }>;
}

export interface SetupView {
  network: string;
  label: string;
  steps: SetupSteps;
  connection: { state: "not_connected" | "connected" | "needs_reconnect"; managedCount: number; managesPlace: boolean; managesChosen: boolean; manageUrl: string | null; connectHref: string | null; pickerPath: string | null };
  canEdit: boolean;
  canCreate: boolean;
  writes: { released: boolean; reason: string | null };
  find: { searchedAt: string; query: { name: string; address?: string }; hits: SetupHit[]; decision: "mine" | "none" | null; chosenRef: string | null } | null;
  draft: SetupDraftView | null;
  /** Stored once the place was seen verified: no screen asks the network again. */
  verified: boolean;
  place: { ref: string; via: "created" | "linked" | null; linked: boolean } | null;
  createStarted: boolean;
  verification: { method: string; requestedAt: string; expectedBy: string | null; source: string; reminderDueAt: string | null; reminderSent: boolean } | null;
}

export type VerificationState = "none" | "pending" | "verified" | "failed";

export interface VerificationOption { method: string; to?: string; needs?: "email" | "phone"; expectedDays?: number }

export interface VerificationRead {
  state: VerificationState;
  method?: string;
  requestedAt: string | null;
  expectedBy: string | null;
  reminderDueAt: string | null;
  reminderSent: boolean;
  options: VerificationOption[];
  manageUrl: string | null;
  /** Days the network says the code stays good, only when its adapter says (absent on an older api: not claimed). */
  codeValidDays?: number | null;
  /** Where the code went, in the network's or the stored listing's own words (absent on an older api: not claimed). */
  sentTo?: string | null;
  start: boolean;
  complete: boolean;
}

export type CreateAnswer =
  | { outcome: "created" | "already_created"; ref: string }
  | { outcome: "exists"; matches: Array<{ ref: string; name: string; address: string }> };

/** Whether the network offers any step at all. */
export const offersSetup = (s: SetupSteps | undefined): boolean => !!s && (s.find || s.draft || s.create || s.verification);

/**
 * The ONE condition the Overview branches on: the business has no connected listing, or the place made here is not verified yet.
 * `verified` is the live read (`null` while it loads or when there is nothing to read). Absent data never opens the setup screens: the Overview
 * then draws as it always did.
 */
export function needsSetup(view: SetupView | undefined, verified: boolean | null): boolean {
  if (!view || !offersSetup(view.steps)) return false;
  // ★A LAPSED TOKEN IS NOT "NOT CONNECTED": the business has a listing, so it keeps the Overview (which carries the reconnect prompt).
  if (view.connection.state === "needs_reconnect") return false;
  if (view.connection.state === "not_connected" || view.connection.managedCount === 0) return true;
  if (view.place && verified !== true && view.verified !== true) return true;
  return false;
}

/** Where the setup stands, in one word, for the header line. */
export function setupPhase(view: SetupView, verified: boolean | null): "find" | "prepare" | "connect" | "create" | "verify" | "done" {
  if (view.place && (verified === true || view.verified)) return "done";
  if (view.place) return "verify";
  if (view.connection.state !== "connected" || view.connection.managedCount === 0) return view.draft?.confirmedAt || !view.steps.draft ? "connect" : view.find?.decision || !view.steps.find ? "prepare" : "find";
  return view.draft?.confirmedAt ? "create" : "prepare";
}

const METHOD_WORDS: Record<string, string> = { postcard: "A postcard", phone_call: "A phone call", text: "A text message", email: "An email", instant: "Right away", other: "Another way" };
export const methodWords = (m: string): string => METHOD_WORDS[m] ?? METHOD_WORDS.other!;

export function dayLabel(iso: string | null | undefined, locale = "en-GB", timeZone?: string): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : formatInBusinessZone(d, locale, { day: "numeric", month: "short" }, timeZone);
}

const METHOD_NOUN: Record<string, string> = { postcard: "postcard", phone_call: "phone call", text: "text message", email: "email", instant: "check", other: "code" };
const DAY_MS = 86_400_000;

/**
 * The "check in progress" block the prototype draws (Presence > Overview, situation "Google is verifying"): "postcard sent 28 Nov", "Postcard to 12 MG Road, Kochi",
 * "Usually arrives in about 5 days. The code on it is valid for 30 days." Every part is said ONLY when it is known: the sent day from the stored request, the
 * destination from the network or the stored listing, the arrival from the stored expected day (never a typed default), the validity from the adapter's own
 * declaration. A part that is not known is left out, never filled in. The day is in the BUSINESS's time zone. Nothing here names a network.
 */
export function checkBlock(
  r: Pick<VerificationRead, "method" | "requestedAt" | "expectedBy" | "codeValidDays" | "sentTo">,
  timeZone?: string,
  locale = "en-GB",
): { sent: string; to: string | null; arrives: string | null; valid: string | null; noun: string } | null {
  const day = dayLabel(r.requestedAt, locale, timeZone);
  if (!day || !r.method) return null;
  const noun = METHOD_NOUN[r.method] ?? METHOD_NOUN.other!;
  const cap = noun.charAt(0).toUpperCase() + noun.slice(1);
  const to = typeof r.sentTo === "string" && r.sentTo.trim() ? `${cap} to ${r.sentTo.trim()}` : null;
  const asked = r.requestedAt ? Date.parse(r.requestedAt) : Number.NaN;
  const by = r.expectedBy ? Date.parse(r.expectedBy) : Number.NaN;
  const days = Number.isFinite(asked) && Number.isFinite(by) ? Math.round((by - asked) / DAY_MS) : 0;
  const arrives = days >= 1 ? `Usually arrives in about ${days} ${days === 1 ? "day" : "days"}.` : null;
  const v = typeof r.codeValidDays === "number" && r.codeValidDays > 0 ? r.codeValidDays : null;
  const valid = v ? `The code on it is valid for ${v} ${v === 1 ? "day" : "days"}.` : null;
  return { sent: `${noun} sent ${day}`, to, arrives, valid, noun };
}

/** "Sent 3 Dec. It usually arrives by 8 Dec." — only what is known. */
export function sentLine(r: Pick<VerificationRead, "requestedAt" | "expectedBy" | "method">, locale = "en-GB"): string | null {
  const sent = dayLabel(r.requestedAt, locale);
  if (!sent) return null;
  const by = dayLabel(r.expectedBy, locale);
  return `${r.method ? `${methodWords(r.method)} was sent` : "Sent"} on ${sent}.${by ? ` It usually arrives by ${by}.` : ""}`;
}

/** The reminder note: said only when one is owed and not yet sent. */
export function reminderNote(r: Pick<VerificationRead, "reminderDueAt" | "reminderSent">, now = Date.now(), locale = "en-GB"): string | null {
  if (r.reminderSent || !r.reminderDueAt) return null;
  const due = new Date(r.reminderDueAt).getTime();
  if (Number.isNaN(due)) return null;
  if (due <= now) return "We will remind you by email if the code has not been entered.";
  return `We will email you a reminder on ${dayLabel(r.reminderDueAt, locale)} if the code has not been entered.`;
}

export const WEB_PAGES_HREF = "/dashboard/website/pages";

/**
 * The address keys to send with a draft edit. A visiting business sends every field (a blank one clears it); a delivery-only business sends only what was typed, because
 * the api merges it into the address it holds and a blank box must not wipe a street entered earlier. ★The country is never sent blank: it would erase the one held.
 */
export function addressOf(f: { delivery: boolean; line1: string; line2: string; city: string; region: string; postalCode: string; country: string }): Record<string, string> {
  const all: Record<string, string> = { line1: f.line1, line2: f.line2, city: f.city, region: f.region, postalCode: f.postalCode };
  const kept = f.delivery ? Object.fromEntries(Object.entries(all).filter(([, v]) => v.trim() !== "")) : all;
  return { ...kept, ...(f.country.trim() ? { country: f.country.trim() } : {}) };
}
