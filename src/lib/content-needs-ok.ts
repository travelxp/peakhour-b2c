import type { InfiniteData } from "@tanstack/react-query";
import type { NeedsOkChannel, NeedsOkQueue, NeedsOkRow, RemoveReason } from "@/hooks/use-needs-ok";
import { toWallInput, wallToInstant } from "@/lib/zoned-time";
import { CHANNEL_COPY, type AutoWriteChannelRow, type ChannelMode } from "@/lib/auto-write";
import { CONTENT_CREATE } from "@/lib/content-nav";

/** Pure helpers for Content › Needs your OK: words, times in the business's zone, filters and the cache edits a decision makes. */

export type QueuePages = InfiniteData<NeedsOkQueue, string | null>;

export const rowKey = (r: Pick<NeedsOkRow, "kind" | "id">): string => `${r.kind}:${r.id}`;

/** Rows of every loaded page, de-duplicated (a page boundary can repeat a row after a refetch), in the api's order. */
export function queueRows(pages: readonly NeedsOkQueue[]): NeedsOkRow[] {
  const seen = new Map<string, NeedsOkRow>();
  for (const p of pages) for (const r of p.items) if (!seen.has(rowKey(r))) seen.set(rowKey(r), r);
  return [...seen.values()];
}

/** The channels that will go out on approve. */
export const chosenOf = (r: NeedsOkRow): NeedsOkChannel[] => r.channels.filter((c) => c.chosen);

const isFuture = (iso: string | null, now: Date): iso is string => iso !== null && new Date(iso).getTime() > now.getTime();

/** True when the channel has no time of its own (never set), as opposed to one that has passed. */
export const noTimeSet = (c: Pick<NeedsOkChannel, "at">): boolean => c.at === null;

/** The time a channel goes out if approved now: its own time while that is ahead, else the next good time Peakhour suggests, else none. */
export function effectiveAt(c: Pick<NeedsOkChannel, "at" | "suggestedAt">, now: Date): string | null {
  if (isFuture(c.at, now)) return c.at;
  return isFuture(c.suggestedAt, now) ? c.suggestedAt : null;
}

/** True when the channel's own time is behind us (or never set), so approving needs the suggested time or a new one. */
export const timeIsPast = (c: Pick<NeedsOkChannel, "at">, now: Date): boolean => !isFuture(c.at, now);

/** Why Approve cannot be pressed yet, in words, or null when it can. */
export function approveBlock(r: NeedsOkRow, now: Date): string | null {
  const chosen = chosenOf(r);
  if (chosen.length === 0) return "Tick Post here on at least one channel.";
  const none = chosen.filter((c) => effectiveAt(c, now) === null);
  const unset = none.find(noTimeSet);
  if (unset) return `Pick a time for ${unset.name}.`;
  if (none.length > 0) return "A time has passed and there is no suggested time yet. Change the time first.";
  return null;
}

const dayKey = (d: Date, zone: string): string => new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const clock = (d: Date, zone: string): string => new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "numeric", minute: "2-digit", hour12: true }).format(d).toLowerCase();
const dayName = (d: Date, zone: string): string => new Intl.DateTimeFormat("en-GB", { timeZone: zone, weekday: "short", day: "numeric", month: "short" }).format(d).replace(",", "");

/** "Thu 24 Dec": a calendar day on the business's clock. */
export function dayLabel(iso: string, zone: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : dayName(d, zone);
}

/** "Today, 7:00 pm", "Tomorrow, 11:00 am", "Thu 3 Dec, 6:00 pm", on the business's clock. Empty for a missing or unreadable time. */
export function whenLabel(iso: string | null | undefined, zone: string, now: Date = new Date()): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const k = dayKey(d, zone);
  const day = k === dayKey(now, zone) ? "Today" : k === dayKey(new Date(now.getTime() + 86_400_000), zone) ? "Tomorrow" : dayName(d, zone);
  return `${day}, ${clock(d, zone)}`;
}

/** The row's "goes out" line: its earliest chosen time, or why there is none. */
export function goesOutLine(r: NeedsOkRow, zone: string, now: Date = new Date()): string {
  if (r.timePassed) return "Time passed, pick a new one";
  const w = whenLabel(r.goesOutAt, zone, now);
  return w || "No time yet";
}

/** "Instagram, Facebook and LinkedIn" */
export function joinWords(names: readonly string[]): string {
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export const KIND_WORDS: Record<NeedsOkRow["kind"], string> = { batch: "Post", news: "News post", idea: "Idea", draft: "Article" };

/** "Post · for Christmas, from your Content plan" is `kind · origin`: the kind, then who made it. */
export function kindLine(r: NeedsOkRow): string {
  return `${KIND_WORDS[r.kind]} · ${r.madeBy.sentByName ? `sent by ${r.madeBy.sentByName}` : r.madeBy.label}`;
}

export interface ChannelChip {
  key: string;
  label: string;
  count: number | string;
}

/** All, then one chip per channel that a loaded row will go out on. A channel's count says "n+" while more pages remain unread. */
export function channelChips(rows: readonly NeedsOkRow[], total: number, hasMore: boolean): ChannelChip[] {
  const by = new Map<string, { label: string; n: number }>();
  for (const r of rows) {
    const list = chosenOf(r).length > 0 ? chosenOf(r) : r.channels;
    for (const c of new Map(list.map((x) => [x.channel, x])).values()) {
      const e = by.get(c.channel);
      if (e) e.n += 1;
      else by.set(c.channel, { label: c.name, n: 1 });
    }
  }
  return [{ key: "all", label: "All", count: total }, ...[...by].map(([key, v]) => ({ key, label: v.label, count: hasMore ? `${v.n}+` : v.n }))];
}

export function rowsForChannel(rows: readonly NeedsOkRow[], channel: string): NeedsOkRow[] {
  if (channel === "all") return [...rows];
  return rows.filter((r) => (chosenOf(r).length > 0 ? chosenOf(r) : r.channels).some((c) => c.channel === channel));
}

/** What a channel's fit pill says. Null fit has no pill. */
export const FIT: Record<NonNullable<NeedsOkChannel["fit"]>, { text: string; tone: "ok" | "info" | "med" }> = {
  good: { text: "Good fit", tone: "ok" },
  test: { text: "Test", tone: "info" },
  not_suggested: { text: "Not suggested", tone: "med" },
};

export const REMOVE_REASONS: ReadonlyArray<{ value: RemoveReason; label: string }> = [
  { value: "wrong_timing", label: "Wrong timing" },
  { value: "not_our_style", label: "Not our style" },
  { value: "not_true", label: "Something is not true" },
];

export const reasonWords = (reason: string | null): string => REMOVE_REASONS.find((r) => r.value === reason)?.label ?? "";

/* ---- time editing ---- */

/** `YYYY-MM-DDTHH:mm` for the datetime field: the channel's time, else its suggestion, on the business's clock. */
export function inputValue(c: Pick<NeedsOkChannel, "at" | "suggestedAt">, zone: string, now: Date): string {
  const iso = effectiveAt(c, now) ?? c.at ?? c.suggestedAt;
  return toWallInput(iso ? new Date(iso) : new Date(now.getTime() + 3_600_000), zone);
}

export const minInput = (zone: string, now: Date): string => toWallInput(now, zone);

/** The last minute of the useful day on the business's clock, for the field's `max`. */
export function maxInput(usefulUntil: string | null, zone: string): string | undefined {
  return usefulUntil ? toWallInput(new Date(usefulUntil), zone) : undefined;
}

/** Checked before saving, so the common slips never reach the api. Returns the words, or null when the time is fine. The api checks again. */
export function timeProblem(local: string, zone: string, usefulUntil: string | null, now: Date): string | null {
  const iso = wallToInstant(local, zone);
  if (!iso) return "Pick a date and time.";
  if (new Date(iso).getTime() <= now.getTime()) return "That time has already passed. Pick a later one.";
  if (usefulUntil && new Date(iso).getTime() > new Date(usefulUntil).getTime()) return afterUsefulWords(usefulUntil, zone);
  return null;
}

export const afterUsefulWords = (usefulUntil: string | null, zone: string): string =>
  usefulUntil ? `That is after ${dayLabel(usefulUntil, zone)}, when this post stops being useful. Pick an earlier time, or move it to your drafts.` : "That is after the day this post stops being useful. Pick an earlier time, or move it to your drafts.";

/** One of the api's refusals in words. `zone` words an AFTER_USEFUL_UNTIL date. */
export function errorWords(err: unknown, zone: string): string {
  const e = (err && typeof err === "object" ? err : {}) as { code?: string; message?: string; details?: unknown };
  const details = (e.details ?? {}) as { usefulUntil?: string };
  switch (e.code) {
    case "TIME_PASSED": return "That time has already passed. Pick a later one.";
    case "AFTER_USEFUL_UNTIL": return afterUsefulWords(details.usefulUntil ?? null, zone);
    case "NOT_PENDING":
    case "ALREADY_DECIDED": return "Someone already decided this post. The list is up to date now.";
    case "SELF_APPROVAL": return "You sent this one. An owner or admin approves it.";
    case "NO_CHANNEL": return "Tick Post here on at least one channel.";
    case "ALREADY_SENT": return "It has already gone out, so it can't be undone here. Stop it on Calendar.";
    // the api words why (30 days over, or a news story past its week); fall back to the 30 days
    case "TOO_LATE": return e.message && !/^HTTP \d+/.test(e.message) ? e.message : "The 30 days are over, so this can't be restored any more.";
    case "CHANGED": return "It was changed after it moved, so it can't go back to this list.";
    default: return e.message && !/^HTTP \d+/.test(e.message) ? e.message : "That didn't work. Try again.";
  }
}

/**
 * Where an approve's toast sends the person: the Calendar, on the first post that IS a Calendar item (`?post=<item id>&date=<yyyy-mm-dd>`). ★THE DAY IS THE BUSINESS'S (`zone`), never the browser's.
 * The newsletter's LinkedIn job (`onCalendar: false`) is not a Calendar item, so it never makes a link; with nothing on the Calendar there is no link.
 */
export function calendarPostHref(scheduled: ReadonlyArray<{ itemId: string; at: string; onCalendar?: false }>, zone: string): string | null {
  const one = scheduled.find((s) => s.onCalendar !== false && Number.isFinite(Date.parse(s.at)));
  if (!one) return null;
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(one.at));
  return `/dashboard/calendar?post=${encodeURIComponent(one.itemId)}&date=${day}`;
}

/** What an approve says: how many went to Calendar, then each channel the api could not schedule, in its own words. */
export function approvedMessage(n: number, notScheduled: ReadonlyArray<{ channel: string; reason: string }> | undefined): string {
  if (n === 0) {
    const why = (notScheduled ?? []).map((m) => m.reason.trim()).filter(Boolean).join(" ");
    return why ? `Nothing was scheduled. ${why}` : "Nothing was scheduled. Try again in a moment.";
  }
  const done = `${n} post${n === 1 ? "" : "s"} scheduled. ${n === 1 ? "It is" : "They are"} on Calendar now.`;
  const missed = (notScheduled ?? []).map((m) => m.reason.trim()).filter(Boolean);
  return missed.length ? `${done} Not scheduled: ${missed.join(" ")}` : done;
}

/** Whether an approve's undo window is still open: the api answers `undoUntil` = now when there is none (a newsletter batch). */
export const undoWindowOpen = (undoUntil: string | null | undefined, now: number = Date.now()): boolean => {
  const t = undoUntil ? Date.parse(undoUntil) : NaN;
  return Number.isFinite(t) && t > now;
};

export const errorCode = (err: unknown): string | null => (err && typeof err === "object" && "code" in err ? String((err as { code: unknown }).code) : null);

/* ---- editing the cached list ---- */

/** Replace one row in every page. */
export function patchRow(data: QueuePages | undefined, row: NeedsOkRow): QueuePages | undefined {
  if (!data) return data;
  return { ...data, pages: data.pages.map((p) => ({ ...p, items: p.items.map((r) => (rowKey(r) === rowKey(row) ? row : r)) })) };
}

/** Take a row off the list and lower the counts that include it. `elsewhere` moves the row to a tile ("scheduled" or "drafts") when it went there. */
export function dropRow(data: QueuePages | undefined, ref: Pick<NeedsOkRow, "kind" | "id">, goesTo?: "scheduled" | "drafts" | "snoozed" | "removed", by = 1): QueuePages | undefined {
  if (!data) return data;
  const k = rowKey(ref);
  if (!data.pages.some((p) => p.items.some((r) => rowKey(r) === k))) return data;
  return {
    ...data,
    pages: data.pages.map((p) => ({
      ...p,
      items: p.items.filter((r) => rowKey(r) !== k),
      total: Math.max(0, p.total - 1),
      elsewhere: goesTo === "scheduled" || goesTo === "drafts" ? { ...p.elsewhere, [goesTo]: p.elsewhere[goesTo] + by } : p.elsewhere,
      snoozed: goesTo === "snoozed" ? p.snoozed + 1 : p.snoozed,
      removed: goesTo === "removed" ? p.removed + 1 : p.removed,
    })),
  };
}

/** The chosen channel's `at`/`chosen` edited in place, before the api answers. */
export function patchChannel(row: NeedsOkRow, channel: string, change: { at?: string; chosen?: boolean }): NeedsOkRow {
  const channels = row.channels.map((c) => (c.channel === channel ? { ...c, ...(change.at !== undefined ? { at: change.at } : {}), ...(change.chosen !== undefined ? { chosen: change.chosen } : {}) } : c));
  const times = channels.filter((c) => c.chosen && c.at).map((c) => c.at!).sort();
  return { ...row, channels, goesOutAt: times[0] ?? row.goesOutAt, ...(change.at !== undefined ? { timePassed: false } : {}) };
}

/** Put one channel's `at` and `chosen` back to what they were, leaving every other channel (and edit) alone. */
export function restoreChannel(row: NeedsOkRow, prior: Pick<NeedsOkChannel, "channel" | "at" | "chosen">): NeedsOkRow {
  const channels = row.channels.map((c) => (c.channel === prior.channel ? { ...c, at: prior.at, chosen: prior.chosen } : c));
  const times = channels.filter((c) => c.chosen && c.at).map((c) => c.at!).sort();
  return { ...row, channels, goesOutAt: times[0] ?? null };
}

/* ---- Automatic writing summary ---- */

export type AutoMode = ChannelMode;
/** The api's per-channel row, as the Settings card reads it (it can say the connection is unknown). */
export type AutoWriteChannel = AutoWriteChannelRow;

export const MODE_WORDS: Record<AutoMode, string> = { off: "Off", ask: "Ask me first", self: "Post by itself" };

/**
 * "Ask me first on Instagram, Facebook and LinkedIn · Off on X". Only connected channels are named. Without `channels` (the api has not shipped
 * per-channel modes yet) the summary names no mode and says so in words instead of failing. When the api could not read the connections it says so,
 * and never claims that no channel is connected.
 */
export function autoWriteSummary(channels: readonly AutoWriteChannel[] | undefined): string {
  if (!channels) return "Choose in Settings › Autonomy";
  if (channels.some((c) => c.connectionUnknown)) return "Could not check which channels are connected";
  const connected = channels.filter((c) => c.connected);
  if (connected.length === 0) return "No channel is connected yet";
  const parts = (["ask", "self", "off"] as const)
    .map((m) => ({ m, names: connected.filter((c) => c.mode === m).map((c) => c.name) }))
    .filter((g) => g.names.length > 0)
    .map((g) => `${MODE_WORDS[g.m]} on ${joinWords(g.names)}`);
  return parts.length > 0 ? parts.join(" · ") : "Choose in Settings › Autonomy";
}

export const CONNECTION_UNKNOWN_WORDS = CHANNEL_COPY.connectionUnknown;

/** Where "Edit in Create" goes for a row. A batch opens its own draft (`?batch=`); the other kinds have no Create address, so they say where they can be found. */
export function editInCreate(r: Pick<NeedsOkRow, "kind" | "id">): { href: string; label: string; note: string | null } {
  if (r.kind === "batch") return { href: `${CONTENT_CREATE}?batch=${encodeURIComponent(r.id)}`, label: "Edit in Create", note: null };
  return { href: CONTENT_CREATE, label: "Open Create", note: r.kind === "draft" ? "Create does not open an article from here, so find it in your drafts." : "Create does not open this one from here. Write the post there, then it comes back for your OK." };
}
