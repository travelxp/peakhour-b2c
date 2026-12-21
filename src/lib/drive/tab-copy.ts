import type { CleanupGroup, CleanupKind, MediaItem, StorageUsage, StoragePackView } from "@/lib/api/media";
import { formatBytes } from "@/lib/api/media";
import { longDate } from "@/lib/storage-copy";
import { daysLeft } from "@/lib/drive/copy";

/**
 * The words and small decisions of the Drive tabs (Clean up, Trash, Storage), free of React so a test can read what a person would.
 * Plain English; every Peaks figure to the nearest 5 (owner rule); no currency beside Peaks; "Trash", never "delete".
 */

const GB = 1024 ** 3;

/** "3.1 GB", one decimal; a figure under 50 MB is told in MB so a small group never reads "0.0 GB". */
export function gbShort(bytes: number): string {
  if (bytes < 0.05 * GB) return formatBytes(bytes);
  return `${(bytes / GB).toFixed(1)} GB`;
}

/** Peaks as a person reads them: to the nearest 5, with thousands separators. The charge itself is the api's own number. */
export function peaksNear5(n: number): string {
  return (Math.round(n / 5) * 5).toLocaleString("en-US");
}

export const fileCountText = (n: number): string => `${n.toLocaleString("en-US")} ${n === 1 ? "file" : "files"}`;

// ── Clean up ──────────────────────────────────────────────────────────────────

/** The row copy of a Clean up group; `count` is the group's whole size. The big-files group is a tip, not a row (see {@link bigFilesTip}). */
export function cleanupRow(kind: CleanupKind, count: number): { title: string; why: string } {
  const files = `${count} ${count === 1 ? "file" : "files"}`;
  switch (kind) {
    case "duplicate_content_hash":
      return { title: "Exact copies", why: `${files} ${count === 1 ? "is a copy" : "are copies"} of another. We keep the newest one.` };
    case "orphan_generated":
      return { title: "Studio previews nobody picked", why: `${count} ${count === 1 ? "picture" : "pictures"} Peakhour made. Hearted ones are not here.` };
    case "unused_90d":
      return { title: "Not used for 90 days", why: `${files} with no use anywhere for three months.` };
    case "large_5mb_plus":
      return { title: "Big files worth making smaller", why: `${files} over 5 MB.` };
  }
}

/** The "where used" line of a file in a group. Everything listed is used nowhere, so say that; a copy also says which file is kept. */
/** Exact copies kept out of Clean up because the file they copy is in the Trash (it may be the only live copy). */
export function heldCopiesText(n: number, mode: "held" | "left"): string {
  const count = n === 1 ? "1 copy" : `${n.toLocaleString("en-US")} copies`;
  const reason = `the file ${n === 1 ? "it copies is" : "they copy is"} in the Trash`;
  if (mode === "held") return `${count} ${n === 1 ? "is" : "are"} held because ${reason}.`;
  // After a move the file may be in this very move, so say so too.
  return `${count} ${n === 1 ? "was" : "were"} left because ${reason.replace("in the Trash", "in the Trash or moving with " + (n === 1 ? "it" : "them"))}.`;
}

export function fileWhere(f: { copyOf: { name: string | null } | null}): string {
  if (f.copyOf) return f.copyOf.name ? `Not used anywhere. A copy of ${f.copyOf.name}, which we keep.` : "Not used anywhere. A copy of another file, which we keep.";
  return "Not used anywhere";
}

export function bigFilesTip(g: Pick<CleanupGroup, "count" | "reclaimableBytes">): { title: string; text: string } {
  return {
    title: `${g.count} ${g.count === 1 ? "file" : "files"} over 5 MB`,
    text: `Replacing ${g.count === 1 ? "it" : "them"} with smaller copies could save about ${gbShort(g.reclaimableBytes)}. We never remove these for you.`,
  };
}

/** Files one press moves at most (the api's per-call limit); a bigger backlog takes more than one press. */
export const CLEANUP_PER_CALL = 1000;

/** "5 files", or "1,000 of 2,400 files" when one press cannot take them all. */
export function moveCountText(count: number): string {
  return count > CLEANUP_PER_CALL ? `${CLEANUP_PER_CALL.toLocaleString("en-US")} of ${fileCountText(count)}` : fileCountText(count);
}

/** The button: "Move 5 files to Trash", or "Move 1,000 of 2,400 files now" when it takes more than one press. */
export const moveButtonText = (count: number): string => (count > CLEANUP_PER_CALL ? `Move ${moveCountText(count)} now` : `Move ${moveCountText(count)} to Trash`);

/**
 * The result line that stays after a move. Files "in use" are only the ones the api refused (`blocked`); the rest of a big backlog is simply not moved yet
 * (`remaining` counts what still matches, the refused ones included), and is said as that.
 */
export function movedLine(r: { deletedCount: number; freedBytes: number; blocked: number; remaining: number; skipped?: number; held?: number; more?: boolean }): { text: string; kind: "done" | "partial" | "none" } {
  const skipped = r.skipped ?? 0;
  // `more` (a list move) says only whether the listing still holds files to move; a group move reports how many from the api.
  const rest = r.more === undefined ? Math.max(0, r.remaining - r.blocked) : r.more ? 1 : 0;
  const inUse = r.blocked > 0 ? `${fileCountText(r.blocked)} ${r.blocked === 1 ? "was" : "were"} left because ${r.blocked === 1 ? "it is" : "they are"} in use now.` : "";
  const held = r.held ?? 0;
  const heldText = held > 0 ? heldCopiesText(held, "left") : "";
  const gone = skipped > 0 ? `${fileCountText(skipped)} ${skipped === 1 ? "was" : "were"} no longer in this clean up.` : "";
  const next = rest > 0 ? (r.more === undefined ? `${fileCountText(rest)} ${rest === 1 ? "is" : "are"} still to move. Press the button again to move the next ones.` : "There are more files to move. Press the button again to move the next ones.") : "";
  if (r.deletedCount === 0) return { kind: "none", text: ["Nothing was moved.", r.blocked > 0 ? "The files you chose are in use now, so they were left alone." : "", gone, heldText, next].filter(Boolean).join(" ") };
  const done = `${fileCountText(r.deletedCount)} moved to Trash. ${gbShort(r.freedBytes)} freed.`;
  return { kind: inUse || gone || heldText || next ? "partial" : "done", text: [done, inUse, gone, heldText, next].filter(Boolean).join(" ") };
}

/** "After this clean up": what the storage bar reads once the chosen files are in Trash, and the one sentence under it. */
export function afterCleanup(u: Pick<StorageUsage, "totalBytes" | "limitBytes" | "limitGb" | "gbUsed">, freeBytes: number): { afterBytes: number; pct: number | null; line: string } | null {
  if (u.limitBytes === null) return null;
  const afterBytes = Math.max(0, u.totalBytes - freeBytes);
  // a limit of 0 is full, not "no limit"
  const pct = u.limitBytes <= 0 ? 100 : Math.min(100, (afterBytes / u.limitBytes) * 100);
  const now = gbShort(u.totalBytes);
  const line = pct < 80 ? `Now ${now}. Enough room that you don't need to add space.` : pct < 100 ? `Now ${now}. Still close to the limit, so you may want to add space.` : `Now ${now}. Still full, so you will need to add space.`;
  return { afterBytes, pct, line };
}

// ── Trash ─────────────────────────────────────────────────────────────────────

/** Days at or under which a file is "Going soon". */
export const GOING_SOON_DAYS = 3;

export function trashLeft(item: Pick<MediaItem, "hardDeleteAfter">, now: Date): { days: number | null; text: string; soon: boolean } {
  const days = daysLeft(item.hardDeleteAfter, now);
  if (days === null) return { days, text: "", soon: false };
  return { days, text: days <= 0 ? "Last day" : `${days} ${days === 1 ? "day" : "days"} left`, soon: days <= GOING_SOON_DAYS };
}

const KIND_WORD: Record<MediaItem["kind"], string> = { image: "Image", video: "Video", document: "Document", font: "Font" };

/** "Image · 5.2 MB", and "shared with your other businesses" for a file the organisation shares. */
export function trashMeta(item: Pick<MediaItem, "kind" | "sizeBytes" | "shared">): string {
  return [KIND_WORD[item.kind], formatBytes(item.sizeBytes), item.shared ? "shared with your other businesses" : ""].filter(Boolean).join(" · ");
}

export function trashSummaryLine(count: number, bytes: number): string {
  return `${fileCountText(count)}${count > 0 ? `, ${gbShort(bytes)}` : ""}. They don't count towards your storage. Each one is removed for good 30 days after it was moved here.`;
}

export type RestoreFailure =
  | { kind: "space"; text: string; needBytes: number | null }
  | { kind: "version"; text: string }
  | { kind: "gone"; text: string }
  | { kind: "shared"; text: string }
  | { kind: "other"; text: string };

/** Why one file did not come back, and what to do next. Each refusal has its own words; none is "try again" when trying again cannot help. */
export function restoreFailure(err: unknown): RestoreFailure {
  const e = err as { status?: number; code?: string; details?: { overByBytes?: number } } | null;
  const status = e?.status;
  if (status === 402 || e?.code === "STORAGE_QUOTA_EXCEEDED") {
    const need = typeof e?.details?.overByBytes === "number" && e.details.overByBytes > 0 ? e.details.overByBytes : null;
    return { kind: "space", needBytes: need, text: need ? `Not enough space to bring this back. It needs ${formatBytes(need)} more.` : "Not enough space to bring this back." };
  }
  if (status === 409) return { kind: "version", text: "This is an earlier version of another file. Bring it back from that file's history." };
  if (status === 410) return { kind: "gone", text: "Its 30 days are over. This file can't come back." };
  if (status === 403) return { kind: "shared", text: "This file is shared with your other businesses. An admin can bring it back." };
  return { kind: "other", text: "That file could not be brought back. Nothing was changed. Try again." };
}

// ── Storage ───────────────────────────────────────────────────────────────────

/** Round a count the way a person says it: "about 1,400", "about 60", never "1,437". */
export function roundCount(n: number): number {
  if (n >= 1000) return Math.floor(n / 100) * 100;
  if (n >= 100) return Math.floor(n / 10) * 10;
  return Math.floor(n);
}

/** How many more photos or videos fit, from this business's own average file size (the storage figures already carry it). Null where there is nothing to average. */
export function roomLeft(u: Pick<StorageUsage, "limitBytes" | "totalBytes" | "byKind">): { freeBytes: number; photos: number | null; videos: number | null } | null {
  if (u.limitBytes === null) return null;
  const freeBytes = Math.max(0, u.limitBytes - u.totalBytes);
  const per = (kind: "image" | "video") => {
    const k = u.byKind?.[kind];
    return k && k.fileCount > 0 && k.bytes > 0 ? roundCount(freeBytes / (k.bytes / k.fileCount)) : null;
  };
  return { freeBytes, photos: per("image"), videos: per("video") };
}

/** The sentence under "You have 15.8 GB left". */
export function roomLine(u: Pick<StorageUsage, "limitBytes" | "totalBytes" | "byKind" | "percentUsed" | "paused">): string {
  const room = roomLeft(u);
  if (!room) return "There is no limit on your account.";
  const parts = [room.photos !== null ? `${room.photos.toLocaleString("en-US")} more photos` : "", room.videos !== null ? `${room.videos.toLocaleString("en-US")} more videos` : ""].filter(Boolean);
  const fits = parts.length > 0 ? `Room for about ${parts.join(" or ")} your usual size. ` : "";
  const pct = u.limitBytes && u.limitBytes > 0 ? (u.totalBytes / u.limitBytes) * 100 : 100;
  const end = u.paused ? "New uploads are stopped." : pct >= 100 ? "New uploads are stopped." : pct >= 80 ? "You are close to the limit." : "You don't need more space yet.";
  return `${fits}${end}`;
}

/** "Almost full: 46.8 GB of 50 GB. New uploads stop at the limit. Your files stay online." Null until 80%, and while the paused banner speaks instead. */
export function almostFullLine(u: Pick<StorageUsage, "limitBytes" | "totalBytes" | "percentUsed" | "paused">): string | null {
  if (u.limitBytes === null || u.paused) return null;
  const pct = u.limitBytes > 0 ? (u.totalBytes / u.limitBytes) * 100 : 100;
  if (pct < 80) return null;
  return `${pct >= 100 ? "Full" : "Almost full"}: ${gbShort(u.totalBytes)} of ${gbShort(u.limitBytes)}. New uploads stop at the limit. Your files stay online.`;
}

export interface PackChoice {
  gb: number;
  peaksPerMonth: number;
  /** Total space after adding it. */
  totalGb: number | null;
  short: number;
}

export function packChoices(u: Pick<StorageUsage, "catalog" | "limitGb">, balance: number | null): PackChoice[] {
  return [...u.catalog]
    .sort((a, b) => a.gb - b.gb)
    .map((c) => ({ gb: c.gb, peaksPerMonth: c.peaksPerMonth, totalGb: u.limitGb === null ? null : u.limitGb + c.gb, short: balance === null ? 0 : Math.max(0, Math.ceil(c.peaksPerMonth - balance)) }));
}

export const addLabel = (c: Pick<PackChoice, "gb" | "peaksPerMonth">): string => `Add ${c.gb} GB · ${peaksNear5(c.peaksPerMonth)} Peaks a month`;

export function addConfirm(c: Pick<PackChoice, "gb" | "peaksPerMonth">, balance: number | null): { title: string; what: string; confirmLabel: string } {
  return {
    title: `Add ${c.gb} GB?`,
    what: `Takes ${peaksNear5(c.peaksPerMonth)} of your ${balance === null ? "" : `${peaksNear5(balance)} `}Peaks now, and again every 30 days until you remove it. The space is yours straight away.`,
    confirmLabel: `Yes, add ${c.gb} GB · ${peaksNear5(c.peaksPerMonth)} Peaks a month`,
  };
}

/** The exact shortfall (never a rounded balance that could hide it): "You need 5 more Peaks. Nothing was charged." */
export function notEnoughPeaks(c: Pick<PackChoice, "peaksPerMonth">, balance: number): string {
  const short = Math.max(1, Math.ceil(c.peaksPerMonth - balance));
  return `You need ${short.toLocaleString("en-US")} more ${short === 1 ? "Peak" : "Peaks"}. Nothing was charged.`;
}

/** One pack the business holds, in a sentence. A removed one says how long the space stays. */
export function packState(p: StoragePackView): { line: string; removed: boolean; paused: boolean } {
  if (p.cancelAtPeriodEnd) return { removed: true, paused: false, line: `Removed. You keep it until ${longDate(p.nextChargeAt)}.` };
  if (p.paused) return { removed: false, paused: true, line: `${peaksNear5(p.peaksPerMonth)} Peaks a month · paused, not enough Peaks to renew.` };
  return { removed: false, paused: false, line: `${peaksNear5(p.peaksPerMonth)} Peaks a month · renews on ${longDate(p.nextChargeAt)}` };
}
export function removeConfirm(p: StoragePackView): { title: string; what: string } {
  // A pack that could not renew is already paused: cancelling it takes effect now, there is no paid month left to keep.
  if (p.paused && !p.cancelAtPeriodEnd) {
    return { title: `Remove ${p.gb} GB?`, what: "Cancelling ends it now, so its space goes at once. Your files stay. If you are over your limit, new uploads stop until you free some space." };
  }
  return {
    title: `Remove ${p.gb} GB?`,
    what: `You keep it until ${longDate(p.nextChargeAt)} and pay nothing more. Your files stay. If you are over your limit then, new uploads stop until you free some space.`,
  };
}
