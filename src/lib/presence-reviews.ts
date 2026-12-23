/**
 * Presence > Reviews: the words and rules the page draws, kept here because this repo runs vitest WITHOUT JSDOM (a rule inside a component is a rule nothing asserts).
 * The api (`peakhour-api` `/v1/presence/reviews/*`) is the authority: it groups, orders, counts, links and refuses. This only says it in plain words.
 * No network is named here: a place and its words arrive on the row.
 */
import type { InboxItem } from "@/lib/api/inbox";
import { formatPeaks } from "@/lib/pricing";

export type ReviewGroup = "careful" | "quick" | "replied" | "spam";
export type ReviewFilter = "waiting" | "replied" | "low" | "all";
export type TriageKind = "complaint" | "question" | "thanks" | "other";

export interface ReviewTriage {
  kind: TriageKind;
  orderIssue: boolean;
  sensitive: boolean;
  topics: string[];
  checkedAt?: string;
}

/** A "working" claim older than this is one whose process died: the api takes it back (mirrors `CLAIM_STALE_MS` in the api). */
export const CLAIM_STALE_MS = 15 * 60_000;

export interface AutoReplyRecord {
  state: "ready" | "held" | "sent" | "skipped";
  source: "written" | "saved";
  text?: string;
  heldReason?: string;
  peaks?: number;
  at?: string;
}

export type AutoReplyView = "none" | "ready" | "sent" | "held" | "writing" | "stalled" | "unconfirmed" | "dropped";

/** Which note a thank-you record gets. Nothing is hidden that the person could act on: a claim that never finished and a send nobody has confirmed both say so. */
export function autoReplyView(a: AutoReplyRecord | undefined, now: number, replyPublished: string | undefined): AutoReplyView {
  if (!a) return "none";
  if (a.state === "sent") return "sent";
  // looked at and not sent: shown only when it cost Peaks, so the charge is explained
  if (a.state === "skipped") return a.peaks && a.peaks > 0 ? "dropped" : "none";
  // a reply is already live: a thank-you that was waiting is moot
  if (replyPublished && replyPublished.trim() !== "") return "none";
  if (a.state === "held" && a.heldReason === "working") {
    const at = a.at ? Date.parse(a.at) : Number.NaN;
    return Number.isFinite(at) && now - at < CLAIM_STALE_MS ? "writing" : "stalled";
  }
  if (a.heldReason === "unconfirmed") return "unconfirmed";
  return a.state === "ready" ? "ready" : "held";
}

/** A row of `GET /v1/presence/reviews/queue`: an inbox row plus what the queue adds. */
export interface QueueReview extends Omit<InboxItem, "review"> {
  review: NonNullable<InboxItem["review"]> & {
    triage?: ReviewTriage;
    spam?: { markedAt: string };
    order?: { orderId: string; number: string; product?: string };
    autoReply?: AutoReplyRecord;
    savedReply?: { savedReplyId: string; at: string };
  };
  group: ReviewGroup;
  place: { name: string } | null;
  similar: { topic: string; count: number; ids: string[] } | null;
  support: { href: string; status: string };
  /** The network's own page for reporting a review (its adapter declares it) and its words. There is no way to report from here and none is attempted. */
  report: { label: string; url: string } | null;
}

export interface ReviewQueueResponse {
  filter: ReviewFilter;
  items: QueueReview[];
  counts: Record<ReviewFilter, number>;
  truncated: boolean;
  locationName: string | null;
}

export const REVIEW_CHIPS: ReadonlyArray<{ key: ReviewFilter; label: string }> = [
  { key: "waiting", label: "Waiting on you" },
  { key: "replied", label: "Replied" },
  { key: "low", label: "1–3 stars" },
  { key: "all", label: "All" },
];

export const URGENCY_NOTE = "Most urgent first";

/** The header over a group of rows. Replied folds: the header carries the number and the rows start closed. */
export function groupHeading(group: ReviewGroup, count: number): string {
  switch (group) {
    case "careful":
      return "Needs a careful reply";
    case "quick":
      return "Quick thank-yous";
    case "replied":
      return `Replied (${count})`;
    case "spam":
      return `Likely spam (${count})`;
  }
}

/** The group a row is the first of, or null when it continues the group above it. */
export function headingFor(items: ReadonlyArray<Pick<QueueReview, "group">>, index: number, counts: Partial<Record<ReviewGroup, number>>): string | null {
  const here = items[index];
  if (!here) return null;
  if (index > 0 && items[index - 1]?.group === here.group) return null;
  return groupHeading(here.group, counts[here.group] ?? 0);
}

export function groupCounts(items: ReadonlyArray<Pick<QueueReview, "group">>): Partial<Record<ReviewGroup, number>> {
  const out: Partial<Record<ReviewGroup, number>> = {};
  for (const i of items) out[i.group] = (out[i.group] ?? 0) + 1;
  return out;
}

export interface Pill {
  key: string;
  text: string;
  tone: "crit" | "med" | "info" | "ok";
}

/** What the triage says about a review, in plain words: a complaint, a question, an order, something sensitive. Thanks and other say nothing extra. */
export function triagePills(r: Pick<QueueReview, "review">): Pill[] {
  const t = r.review.triage;
  const out: Pill[] = [];
  if (r.review.spam) out.push({ key: "spam", text: "Likely spam", tone: "med" });
  if (!t) return out;
  if (t.kind === "complaint") out.push({ key: "complaint", text: "Complaint", tone: "crit" });
  if (t.kind === "question") out.push({ key: "question", text: "Question", tone: "info" });
  if (t.orderIssue) out.push({ key: "order", text: r.review.order ? `Order #${r.review.order.number}` : "About an order", tone: "crit" });
  if (t.sensitive) out.push({ key: "sensitive", text: "Sensitive: read it yourself", tone: "crit" });
  return out;
}

/** The Support link line: the review IS the Support item, so one status is shown in both places. */
export function supportLine(status: string): string {
  const words: Record<string, string> = { queued: "waiting", in_review: "being looked at", waiting_on_customer: "waiting on the customer", resolved: "done", closed: "closed" };
  return `Linked to Support · same status (${words[status] ?? status.replaceAll("_", " ")})`;
}

const TIMES: Record<number, string> = { 1: "once", 2: "twice" };

/**
 * "You answered a similar delivery review twice this month. Open them to keep this reply consistent. Free." (prototype, Presence > Reviews), or nothing.
 * The topic is the api's own word for what the reviews share (never typed here); the count is the api's.
 */
const LATE = /\b(late|later|delay(s|ed)?|took (too )?long|days? (late|to arrive)|slow)\b/i;

export function similarLine(similar: QueueReview["similar"], ownText?: string): string | null {
  if (!similar || similar.count < 1) return null;
  // the drawn "late-delivery" is said only when the topic is delivery AND this review itself speaks of lateness; otherwise the api's own topic word
  const raw = similar.topic.trim();
  const topic = raw === "delivery" && ownText && LATE.test(ownText) ? "late-delivery" : raw;
  const times = TIMES[similar.count] ?? `${similar.count} times`;
  return `You answered a similar${topic ? ` ${topic}` : ""} review ${times} this month.`;
}

/** The ids the strip can open (the api sends at most five of a larger count), or none. */
export function similarShowLabel(similar: QueueReview["similar"]): { label: string; ids: string[] } | null {
  if (!similar || similar.count < 1 || similar.ids.length === 0) return null;
  const n = similar.ids.length;
  return { label: n === similar.count ? `Show the ${n}` : `Show the latest ${n}`, ids: similar.ids.slice(0, 5) };
}

/** A replied review the strip shows: what the api sends back for `GET /v1/presence/reviews/similar`. */
export interface SimilarReview {
  _id: string;
  source: string;
  status: string;
  subject?: string;
  body?: string;
  createdAt: string;
  contact?: { name?: string };
  review: { rating?: number; replyPublished?: string; replyPublishedAt?: string };
}

/** Why a drafted thank-you was held and not sent, in words. Unknown reasons say so rather than guess. */
export function heldWords(reason: string | undefined): string {
  switch (reason) {
    case "has_phone":
      return "It has a phone number in it.";
    case "has_link":
      return "It has a link in it.";
    case "has_email":
      return "It has an email address in it.";
    case "has_personal_detail":
      return "It has a personal detail in it.";
    case "offer":
      return "It mentions a discount or an offer.";
    case "promise":
      return "It makes a promise.";
    case "too_long":
      return "It is longer than two sentences.";
    case "not_specific":
      return "It does not mention anything from the review.";
    case "repeats_opening":
      return "It starts the way one of your last 20 replies did.";
    case "unconfirmed":
      return "Peakhour could not tell whether this was sent. Nothing will be sent again by itself.";
    case "unverified":
      return "Peakhour could not check whether this went out. Check it where the review is before sending it again.";
    case "did_not_go_through":
      return "It did not go through. Nothing was sent.";
    case "answered_by_person":
      return "You replied yourself.";
    case "no_longer_eligible":
      return "The review changed while it was being written, so it was not sent.";
    case "answered_elsewhere":
      return "Someone had already replied.";
    case "missing_detail":
      return "A saved reply needs a detail this review does not have, like the product.";
    case "reply_rejected":
      return "The network turned the reply down.";
    case "send_failed":
      return "It could not be sent just now.";
    case "no_saved_reply":
      return "You have no saved thank-you reply to use.";
    case "not_charged":
      return "Peaks could not be taken for it.";
    case "model_down":
      return "The writer was not available.";
    default:
      return "Peakhour held it for you to read first.";
  }
}

export type AutonomyMode = "off" | "ask" | "auto";
export type AutonomySource = "written" | "saved";
export interface ReviewAutonomy {
  mode: AutonomyMode;
  source: AutonomySource;
  setAt: string | null;
  /** The rate card's price of one written reply, or null with no row. */
  writtenPeaks: number | null;
  canChoose: boolean;
  /** This role may change the setting (the api refuses anyone below editor). Only they are offered the switch. */
  canEdit: boolean;
}

export const MODE_OPTIONS: ReadonlyArray<{ key: AutonomyMode; label: string; hint: string }> = [
  { key: "off", label: "Off", hint: "Nothing is written for you. You answer every review." },
  { key: "ask", label: "Ask me first", hint: "Peakhour writes a thank-you for 4 and 5 star reviews and waits for you to send it." },
  { key: "auto", label: "Send by itself", hint: "Peakhour sends the thank-you as soon as it passes its checks." },
];

/** Which modes this person is offered: nothing to a role that cannot edit; Off to anyone who can; Ask me first and Send by itself to an owner or admin, and not with a written source that has no price. */
export function modeAllowed(mode: AutonomyMode, a: Pick<ReviewAutonomy, "canChoose" | "canEdit" | "writtenPeaks" | "source">): boolean {
  if (!a.canEdit) return false;
  if (mode === "off") return true;
  return a.canChoose && !(a.source === "written" && a.writtenPeaks === null);
}

/** Peaks as a person reads them: to the nearest 5 (owner rule), through the shared Peaks formatter. The charge itself is the rate card's number. */
export function shownPeaks(peaks: number): string {
  return formatPeaks(Math.max(5, Math.round(peaks / 5) * 5));
}

/** The price line for the written source, from the rate card's number. Null: no price, and written replies cannot be switched on. */
export function writtenPriceLine(peaks: number | null): string {
  if (peaks === null) return "The price is not available right now, so written replies cannot be switched on.";
  if (peaks <= 0) return "Free.";
  return `${shownPeaks(peaks)} Peaks for each reply it writes.`;
}

export const SOURCE_OPTIONS: ReadonlyArray<{ key: AutonomySource; label: string }> = [
  { key: "written", label: "Written from the review" },
  { key: "saved", label: "My saved replies" },
];

export const ALWAYS_ASKS: ReadonlyArray<string> = [
  "1 to 3 star reviews",
  "Complaints and questions",
  "Anything about an order, or a sensitive subject",
  "Any reply with a phone number, a link or a personal detail",
];

/** The line under the mode, saying what it will do with the choice made. */
export function modeSummary(mode: AutonomyMode, source: AutonomySource, writtenPeaks: number | null): string {
  if (mode === "off") return "Off. Every review waits for you.";
  const how = source === "written" ? `written from the review (${writtenPeaks === null ? "price not available" : writtenPeaks <= 0 ? "free" : `${shownPeaks(writtenPeaks)} Peaks each`})` : "taken from your saved replies (free)";
  return mode === "ask" ? `Peakhour will draft thank-yous ${how} and wait for you to send them.` : `Peakhour will send thank-yous ${how} once they pass its checks. Each one is in your work log, and you can edit it afterwards.`;
}
