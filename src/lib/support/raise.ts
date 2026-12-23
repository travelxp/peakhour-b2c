import type { Blocking, TicketCategory, TicketContext } from "@/lib/api/support";

import { formatInBusinessZone } from "@/lib/zoned-format";
/** Raise a ticket: the rules that do not need a screen (kinds, file limits, the draft, what is sent), so the dialog and its tests share them. */

export type RaiseKind = "bug" | "question" | "idea";

export const KIND_COPY: Record<RaiseKind, { title: string; label: string; placeholder: string; eta: string; category: TicketCategory }> = {
  bug: {
    title: "Report a problem",
    label: "What happened, and what did you expect?",
    placeholder: "The product pictures on Stock show grey boxes since this morning.",
    eta: "Usually answered within 1 working day",
    category: "bug",
  },
  question: {
    title: "Ask a question",
    label: "What do you want to know?",
    placeholder: "Can my manager get the Monday email too?",
    eta: "Peakhour answers first, free",
    category: "question",
  },
  idea: {
    title: "Suggest an improvement",
    label: "What would make Peakhour better for you?",
    placeholder: "Let me download my Peaks history each month.",
    eta: "We read every idea and tell you what we decide",
    category: "improvement",
  },
};

export const kindForCategory = (c: string): RaiseKind => (c === "bug" ? "bug" : c === "question" ? "question" : "idea");

export const MAX_TEXT = 8192;
export const MAX_FILES = 5;
export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const VIDEO_TYPES = ["video/mp4", "video/webm"] as const;
export const ACCEPT = [...IMAGE_TYPES, ...VIDEO_TYPES].join(",");
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
export const MAX_VIDEO_SECONDS = 120;
/** Text shorter than this is not worth a lookup for a known problem or an answer. */
export const MATCH_MIN_CHARS = 12;
export const MATCH_DEBOUNCE_MS = 600;

export interface FileCheck {
  ok: boolean;
  /** Why the file was refused, in the person's words. */
  reason?: string;
}

/** The checks the api repeats (415 FILE_TYPE, 413 FILE_TOO_LARGE); doing them first means a bad file never starts an upload. */
export function checkFile(file: { name: string; type: string; size: number }, alreadyHave: number, durationSec?: number): FileCheck {
  if (alreadyHave >= MAX_FILES) return { ok: false, reason: `You can attach up to ${MAX_FILES} files.` };
  const image = (IMAGE_TYPES as readonly string[]).includes(file.type);
  const video = (VIDEO_TYPES as readonly string[]).includes(file.type);
  if (!image && !video) return { ok: false, reason: `${file.name} isn't a picture or a video we can use. Use PNG, JPEG or WebP pictures, or MP4 or WebM videos.` };
  if (image && file.size > MAX_IMAGE_BYTES) return { ok: false, reason: `${file.name} is over 10 MB. Pictures can be up to 10 MB.` };
  if (video && file.size > MAX_VIDEO_BYTES) return { ok: false, reason: `${file.name} is over 100 MB. Videos can be up to 100 MB.` };
  if (video && durationSec !== undefined && durationSec > MAX_VIDEO_SECONDS) return { ok: false, reason: `${file.name} is longer than 2 minutes. Videos can be up to 2 minutes.` };
  if (file.size <= 0) return { ok: false, reason: `${file.name} is empty.` };
  return { ok: true };
}

/** "t•••@tablestory.in" (what we tell the person we will email, without printing the address in full). */
export function maskEmail(email: string | undefined | null): string | null {
  if (!email || !email.includes("@")) return null;
  const [local, domain] = email.split("@");
  if (!local || !domain) return null;
  return `${local[0]}•••@${domain}`;
}

/** "Chrome 131" from a user agent; "This browser" when it is none we know. */
export function browserLabel(ua: string): string {
  const m = /(Edg|OPR|Chrome|Firefox|Version)\/(\d+)/.exec(ua);
  if (!m) return "This browser";
  const name = m[1] === "Edg" ? "Edge" : m[1] === "OPR" ? "Opera" : m[1] === "Version" ? "Safari" : m[1];
  return `${name} ${m[2]}`;
}

// ── The draft ────────────────────────────────────────────────

export const DRAFT_KEY = "ph:support-draft";
const KINDS: readonly RaiseKind[] = ["bug", "question", "idea"];
/** A draft belongs to one person in one business: another sign-in on the same browser tab never sees it. */
export const draftScope = (userId: string | undefined, businessId: string | undefined): string => `${userId ?? "-"}:${businessId ?? "-"}`;
const draftKey = (k: RaiseKind, scope: string): string => `${DRAFT_KEY}:${scope}:${k}`;

export interface Draft {
  kind: RaiseKind;
  text: string;
  blocking: Blocking;
  savedAt?: number;
}

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

function readDraft(kind: RaiseKind, scope: string): Draft | null {
  const raw = storage()?.getItem(draftKey(kind, scope));
  if (!raw) return null;
  try {
    const d = JSON.parse(raw) as Partial<Draft>;
    if (!d || typeof d.text !== "string") return null;
    return { kind, text: d.text.slice(0, MAX_TEXT), blocking: d.blocking === "yes" || d.blocking === "partly" ? d.blocking : "no", savedAt: typeof d.savedAt === "number" ? d.savedAt : 0 };
  } catch {
    return null;
  }
}

/** One draft per kind, so asking for one kind (or "Report this") never touches an unsent draft of another. With no kind: the newest one. */
export function loadDraft(kind: RaiseKind | undefined, scope: string): Draft | null {
  if (kind) return readDraft(kind, scope);
  const all = KINDS.map((k) => readDraft(k, scope)).filter((d): d is Draft => d !== null);
  return all.sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0))[0] ?? null;
}

/** Called only when the person types: an empty text removes that kind's draft, nothing else. */
export function saveDraft(d: Draft, scope: string): void {
  const s = storage();
  if (!s) return;
  try {
    if (!d.text.trim()) s.removeItem(draftKey(d.kind, scope));
    else s.setItem(draftKey(d.kind, scope), JSON.stringify({ text: d.text, blocking: d.blocking, savedAt: Date.now() }));
  } catch {
    // storage full or blocked: the draft just does not survive a close
  }
}

export function clearDraft(kind: RaiseKind | undefined, scope: string): void {
  try {
    for (const k of kind ? [kind] : KINDS) storage()?.removeItem(draftKey(k, scope));
  } catch {
    // nothing to clear
  }
}

// ── What is sent with a ticket ───────────────────────────────

/** A row in "Sent with your ticket". `keys` are the context fields that go when the person presses Remove (empty: the row cannot be removed). */
export interface ContextRow {
  id: "page" | "business" | "you" | "error" | "item" | "device";
  label: string;
  value: string;
  keys: ReadonlyArray<keyof TicketContext>;
  /** Only for problems. */
  bugOnly?: boolean;
}

/** The context the api gets: what is left after the person removed rows. */
export function applyRemoved(context: TicketContext, removed: ReadonlySet<ContextRow["id"]>, rows: ReadonlyArray<ContextRow>): TicketContext {
  const out: TicketContext = { ...context };
  for (const r of rows) {
    if (!removed.has(r.id)) continue;
    for (const k of r.keys) delete out[k];
  }
  return out;
}

// ── The last error ───────────────────────────────────────────

type LastError = NonNullable<TicketContext["lastError"]>;

/**
 * What goes in "Last error". An error the person pressed "Report this" on carries its own message, request number, path and digest,
 * and nothing is borrowed from another call: the newest failed request joins it only when its path is the pressed error's path.
 * With no error pressed, the newest failure from the last half hour is offered as it is.
 */
export function resolveLastError(
  pressed: { message: string; requestId?: string; path?: string; digest?: string } | undefined,
  recent: { message: string; requestId?: string; path: string; at: string } | null,
  now = Date.now(),
): LastError | undefined {
  if (pressed) {
    const same = recent && pressed.path !== undefined && recent.path === pressed.path && now - Date.parse(recent.at) <= 2 * 60_000 ? recent : null;
    return {
      message: pressed.message,
      requestId: pressed.requestId ?? same?.requestId,
      path: pressed.path,
      digest: pressed.digest,
      at: same?.at ?? new Date(now).toISOString(),
    };
  }
  if (!recent) return undefined;
  return { message: recent.message, requestId: recent.requestId, path: recent.path, at: recent.at };
}

/** "“Couldn't load pictures” at 4:10 pm · request 7f3a-21c9" (a render error shows its digest as "ref"). */
export function lastErrorLine(e: LastError): string {
  const when = e.at ? formatInBusinessZone(e.at, undefined, { hour: "numeric", minute: "2-digit" }) : "";
  return `“${e.message}”${when ? ` at ${when}` : ""}${e.requestId ? ` · request ${e.requestId}` : ""}${e.digest ? ` · ref ${e.digest}` : ""}`;
}
