import type { ActivityRow, ConversationMessage, WhatsAppPerson } from "@/lib/api/control-plane";
import { calendarDay } from "@/lib/control-plane-activity";

/**
 * The pure half of Settings > Peakhour on WhatsApp's person switcher and its
 * WhatsApp-style dates (owner decisions 2026-12-14). Vitest runs in node with no
 * render tests, so each decision lives here and the components lay out.
 *
 * ★EVERY DAY IS THE BUSINESS'S DAY: the zone is passed in, never the host's.
 */

// ── Dates ─────────────────────────────────────────────────────────────────

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

/** `YYYY-MM-DD` parts, from a label this module produced. */
function parts(day: string): { y: number; m: number; d: number } {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return { y, m, d };
}

/** The weekday of a calendar label, with no zone involved. */
function weekdayOf(day: string): string {
  const { y, m, d } = parts(day);
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]!;
}

/** `28 Nov`, or `28 Nov 2025` once the year is not this one. Fixed month names: no locale or ICU version moves them. */
function dayMonth(day: string, today: string): string {
  const { y, m, d } = parts(day);
  return `${d} ${MONTHS[m - 1]}${y === parts(today).y ? "" : ` ${y}`}`;
}

/** How many calendar days before `today` a label is (0 = today); null when it is later or unreadable. */
function daysBefore(day: string, today: string): number | null {
  const a = parts(day);
  const b = parts(today);
  const diff = Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86_400_000);
  return Number.isFinite(diff) && diff >= 0 ? diff : null;
}

/**
 * A day separator, as WhatsApp words it: Today, Yesterday, the weekday for the
 * rest of the last 7 days, else `28 Nov` (with the year when it is not this one).
 */
export function dayHeading(day: string, today: string): string {
  const ago = daysBefore(day, today);
  if (ago === 0) return "Today";
  if (ago === 1) return "Yesterday";
  if (ago !== null && ago < 7) return weekdayOf(day);
  return dayMonth(day, today);
}

/** `9:40 am` in `timeZone`. */
export function clockTime(ms: number, timeZone: string): string {
  if (Number.isNaN(ms)) return "";
  const f = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(ms));
  return f.replace(/\s?(AM|PM)$/, (_, ap: string) => ` ${ap.toLowerCase()}`).replace(/ /g, " ");
}

/** The calendar day an instant falls on in `timeZone`. */
export function dayOf(ms: number, timeZone: string): string {
  return calendarDay(new Date(ms), timeZone);
}

/**
 * A person chip's time: the clock today (`9:40 am`), then `yesterday`, the
 * weekday within the last 7 days, else `4 Dec`. Null when they have no messages.
 */
export function chipWhen(lastMessageAt: string | null, nowMs: number, timeZone: string): string | null {
  if (!lastMessageAt) return null;
  const at = Date.parse(lastMessageAt);
  if (Number.isNaN(at)) return null;
  const day = dayOf(at, timeZone);
  const today = dayOf(nowMs, timeZone);
  const ago = daysBefore(day, today);
  if (ago === 0) return clockTime(at, timeZone);
  if (ago === 1) return "yesterday";
  if (ago !== null && ago < 7) return weekdayOf(day);
  return dayMonth(day, today);
}

/** `4 Dec 2026`, or `4 Dec` when `nowMs` is given and the date is this year's: a date for "verified on". */
export function fullDate(iso: string | null, timeZone: string, nowMs?: number): string | null {
  if (!iso) return null;
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return null;
  const day = dayOf(at, timeZone);
  if (nowMs !== undefined) return dayMonth(day, dayOf(nowMs, timeZone));
  const { y, m, d } = parts(day);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/**
 * The instant the screen reads "now" as. It moves only when the calendar day in
 * `timeZone` has changed since `prevMs`, so a tab left open past midnight says
 * Yesterday and Today correctly without redrawing every minute.
 */
export function nextNow(prevMs: number, nowMs: number, timeZone: string): number {
  return dayOf(prevMs, timeZone) === dayOf(nowMs, timeZone) ? prevMs : nowMs;
}

// ── Grouping, newest day first ────────────────────────────────────────────

export interface DayGroup<T> {
  /** `YYYY-MM-DD` in the business zone, or `unknown`. */
  key: string;
  label: string;
  items: T[];
}

function groupByDay<T>(
  items: readonly T[],
  at: (item: T) => number,
  opts: { nowMs: number; timeZone: string },
): DayGroup<T>[] {
  const today = dayOf(opts.nowMs, opts.timeZone);
  const groups = new Map<string, DayGroup<T>>();
  for (const item of items) {
    const ms = at(item);
    const key = Number.isNaN(ms) ? "unknown" : dayOf(ms, opts.timeZone);
    let g = groups.get(key);
    if (!g) {
      g = { key, label: key === "unknown" ? "Date unknown" : dayHeading(key, today), items: [] };
      groups.set(key, g);
    }
    g.items.push(item);
  }
  // Days newest first (a label sorts as a date; `unknown` goes last), whatever the arrival order.
  const ordered = [...groups.values()].sort((a, b) => (a.key === "unknown" ? 1 : b.key === "unknown" ? -1 : a.key < b.key ? 1 : a.key > b.key ? -1 : 0));
  // Inside a day, oldest to latest (callers flip it where they want the reverse).
  for (const g of ordered) g.items.sort((x, y) => at(x) - at(y) || 0);
  return ordered;
}

/** A chat: days newest first (Today at the top), messages inside a day oldest to latest. */
export function groupChatByDay(
  messages: readonly ConversationMessage[],
  opts: { nowMs: number; timeZone: string },
): DayGroup<ConversationMessage>[] {
  return groupByDay(messages, (m) => Date.parse(m.sentAt), opts);
}

/** The ledger: days newest first, and rows newest first inside a day, as the api sends them. */
export function groupActivityByDay(
  rows: readonly ActivityRow[],
  opts: { nowMs: number; timeZone: string },
): DayGroup<ActivityRow>[] {
  const groups = groupByDay(rows, (r) => Date.parse(r.occurredAt), opts);
  // Newest first inside a day. A stable sort keeps rows of one instant in the api's order.
  for (const g of groups) g.items.sort((a, b) => (Date.parse(b.occurredAt) || 0) - (Date.parse(a.occurredAt) || 0));
  return groups;
}

/** A row's time of day, the date being in the heading above it. */
export function rowTime(iso: string, timeZone: string): string {
  const at = Date.parse(iso);
  return Number.isNaN(at) ? "" : clockTime(at, timeZone);
}

// ── The person switcher ───────────────────────────────────────────────────

/** How many people show as chips before "N more". */
export const CHIP_LIMIT = 4;

export interface PersonChips {
  chips: WhatsAppPerson[];
  /** Everyone not shown as a chip, most recent first. */
  more: WhatsAppPerson[];
}

/**
 * The chips and the menu. `people` arrives most recent first. The 4 most recent
 * are chips; a person picked from the menu (`pinnedId`) takes the last chip's
 * place for this visit, and the person it displaces moves into the menu.
 */
export function personChips(people: readonly WhatsAppPerson[], pinnedId: string | null): PersonChips {
  const top = people.slice(0, CHIP_LIMIT);
  const pinned = pinnedId ? people.find((p) => p.contactId === pinnedId) : undefined;
  const chips = pinned && !top.includes(pinned) ? [...top.slice(0, CHIP_LIMIT - 1), pinned] : [...top];
  const shown = new Set(chips.map((p) => p.contactId));
  return { chips, more: people.filter((p) => !shown.has(p.contactId)) };
}

/** The menu's search: a case-insensitive match on the name, order kept. */
export function findPeople(people: readonly WhatsAppPerson[], query: string): WhatsAppPerson[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...people];
  return people.filter((p) => (p.name ?? "").toLowerCase().includes(q));
}

/**
 * Whether the "Chat with:" switcher shows: an owner or admin with somebody to
 * pick. Every other role has only their own chat (the api refuses anyone
 * else's), so there is nothing to switch.
 */
export function showsPersonPicker(isAdmin: boolean, people: readonly WhatsAppPerson[]): boolean {
  return isAdmin && people.length > 1;
}

/** A person's display name; a person with none on file is "A teammate". */
export function personName(p: Pick<WhatsAppPerson, "name">): string {
  return p.name?.trim() || "A teammate";
}

/** Who is shown by default: the viewer's own chat, else the most recent. */
export function defaultPerson(people: readonly WhatsAppPerson[]): WhatsAppPerson | null {
  return people.find((p) => p.isSelf) ?? people[0] ?? null;
}

/** The chat header: `Asha's chat with Peakhour`, by name for oneself too. */
export function chatTitle(p: WhatsAppPerson): string {
  return `${possessive(personName(p))} chat with Peakhour`;
}

/** `+9198XXXXXX07 · admin · verified 4 Dec` (the year only when it is not this one). */
export function chatSubtitle(p: WhatsAppPerson, timeZone: string, nowMs: number): string {
  const role = p.role ? p.role.toLowerCase() : null;
  const when = fullDate(p.verifiedAt, timeZone, nowMs);
  return [p.maskedNumber, role, when ? `verified ${when}` : null].filter(Boolean).join(" · ");
}

/** `Asha's`, `Jonas'`. */
export function possessive(name: string): string {
  return `${name}${/s$/i.test(name) ? "'" : "'s"}`;
}

/** The search box's placeholder: `Search Asha's chat…`. */
export function searchPlaceholder(p: WhatsAppPerson): string {
  return `Search ${possessive(personName(p))} chat…`;
}

/** A message's meta line: `Peakhour · 9:40 am` on Peakhour's lines, the time alone on the person's own. */
export function messageMeta(sender: "merchant" | "peakhour", time: string): string {
  if (sender !== "peakhour") return time;
  return time ? `Peakhour · ${time}` : "Peakhour";
}

/** A line cut into plain and matching runs, for highlighting a search. Case-insensitive; no regex, so no query can break it. */
export function highlightParts(text: string, query: string): Array<{ text: string; match: boolean }> {
  const q = query.trim().toLowerCase();
  if (!q) return [{ text, match: false }];
  const lower = text.toLowerCase();
  // Lowercasing can change a string's length (some scripts); then offsets would drift, so show it plain.
  if (lower.length !== text.length) return [{ text, match: false }];
  const out: Array<{ text: string; match: boolean }> = [];
  let from = 0;
  for (let at = lower.indexOf(q); at !== -1; at = lower.indexOf(q, from)) {
    if (at > from) out.push({ text: text.slice(from, at), match: false });
    out.push({ text: text.slice(at, at + q.length), match: true });
    from = at + q.length;
  }
  if (from < text.length) out.push({ text: text.slice(from), match: false });
  return out;
}

export const CHAT_NO_MATCH = "No messages match";
export const CHAT_NO_MESSAGES = "No messages yet";
export const TAPPED_BUTTON_TEXT = "tapped a button";
export const SHOW_OLDER_DAYS = "Show older days";
