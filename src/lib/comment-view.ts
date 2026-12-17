import type { CheckRun, CommentRef, CommentState } from "@/lib/api/comments";
import type { CommentRow } from "@/lib/content-comments";

/**
 * The pure half of the redesigned Content > Comments: which tab a comment is in, the most-urgent-first order with the thank-yous folded at the bottom, and a saved reply
 * filled in for one person. The filling mirrors the api (helpers/saved-reply-fill.ts) so the words in the box are the words that will be sent; the api fills them again for
 * the replies it prepares, with the same rules.
 */
/** How long a Send waits before it is posted, so Undo can take it back. */
export const undoWindow = { ms: 5000 };

export type CommentTab = "need" | "ans" | "hid";

/** The id the api keeps a comment's status under. A LinkedIn comment is its URN (the key Leads already uses for it); every other app, its own comment id. */
export function refOf(r: CommentRow): CommentRef {
  return { channel: r.channel, commentKey: r.channel === "linkedin" ? (r.target.commentUrn ?? r.id) : r.id };
}
export const refKey = (r: CommentRef): string => `${r.channel}:${r.commentKey}`;

/** Local changes made on this screen and not yet in the api's status (an Undo window, a request in flight). */
export interface LocalMark {
  answered?: boolean;
  done?: boolean;
  /** The reply's words, shown under the comment. Held in this tab only; never saved with the status. */
  sent?: string;
}

export function tabOf(r: CommentRow, st: CommentState | undefined, local: LocalMark | undefined): CommentTab {
  if (r.hidden) return "hid";
  if (local?.answered || local?.done || st?.state || !r.open) return "ans";
  return "need";
}

/** 0 a complaint or a buying question, 1 any other question, 2 everything else (a thank-you, a casual line). */
export function rankOf(r: CommentRow): 0 | 1 | 2 {
  if (r.category === "complaint" || r.category === "buying") return 0;
  return r.text.includes("?") ? 1 : 2;
}

/** Most urgent first: complaints and buying questions, then questions, oldest first inside each. "Oldest first" is by age alone. */
export function sortComments(rows: readonly CommentRow[], order: "urgent" | "oldest"): CommentRow[] {
  const byAge = (a: CommentRow, b: CommentRow) => a.at.localeCompare(b.at);
  return [...rows].sort(order === "urgent" ? (a, b) => rankOf(a) - rankOf(b) || byAge(a, b) : byAge);
}

/** The rows that fold into one row at the bottom (only in the urgent order of the Needs a reply tab, with no search). */
export function splitFold(sorted: readonly CommentRow[]): { main: CommentRow[]; fold: CommentRow[] } {
  return { main: sorted.filter((r) => rankOf(r) < 2), fold: sorted.filter((r) => rankOf(r) === 2) };
}

export function firstNameOf(author: string | undefined): string {
  const a = (author ?? "").trim();
  if (!a || a.startsWith("@") || /^(a|an|someone|anonymous)\b/i.test(a)) return "";
  const first = a.split(/\s+/)[0] ?? "";
  if (!/^[\p{L}][\p{L}'’-]{0,39}$/u.test(first)) return "";
  return first.charAt(0).toLocaleUpperCase() + first.slice(1);
}

const FALLBACK = { "first name": "there", city: "your city", product: "order" } as const;

/** Fill {first name}, {city} and {product}; says which the comment could not fill. */
export function fillSaved(text: string, ctx: { author?: string; city?: string; product?: string }): { text: string; missing: string[] } {
  const values: Record<keyof typeof FALLBACK, string> = { "first name": firstNameOf(ctx.author), city: (ctx.city ?? "").trim(), product: (ctx.product ?? "").trim() };
  const missing = new Set<string>();
  const out = text.replace(/\{(first name|city|product)\}/gi, (_m, k: string) => {
    const name = k.toLowerCase() as keyof typeof FALLBACK;
    if (values[name]) return values[name];
    missing.add(name);
    return FALLBACK[name];
  });
  return { text: out, missing: [...missing] };
}

export function wordingsOf(r: { body: string; bodies?: readonly string[] }): string[] {
  return [r.body, ...(r.bodies ?? [])].filter((w) => w.trim() !== "");
}
export function pickWording(r: { body: string; bodies?: readonly string[] }, n: number): string {
  const all = wordingsOf(r);
  return all[Math.abs(Math.trunc(n)) % all.length] ?? r.body;
}

/** Saved replies that fit this comment (a free word match on the title and words), most used first; the rest follow. */
export function splitSaved<T extends { title: string; body: string; usageCount: number }>(saved: readonly T[], text: string): { fit: T[]; rest: T[] } {
  const words = new Set(text.toLowerCase().match(/\p{L}{4,}/gu) ?? []);
  const score = (s: T) => (`${s.title} ${s.body}`.toLowerCase().match(/\p{L}{4,}/gu) ?? []).filter((w) => words.has(w)).length;
  const fit = saved.filter((s) => score(s) >= 2).sort((a, b) => score(b) - score(a) || b.usageCount - a.usageCount);
  return { fit, rest: saved.filter((s) => !fit.includes(s)) };
}

/** "5 min", "3 h", "2 d": how long ago, in the shortest honest unit. */
export function ageOf(iso: string, now = Date.now()): string {
  const ms = Math.max(0, now - new Date(iso).getTime());
  const m = Math.round(ms / 60_000);
  if (m < 60) return `${Math.max(1, m)} min`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h` : `${Math.round(h / 24)} d`;
}

/**
 * Which of the comments sent to the api's similar-comment check need no second call. The api remembers every comment it checked, so a settled comment is simply not sent again.
 * A run that ended early ("stopped": no Peaks, busy, model down) settles only the comments it got to; a comment it turned away as "not_checked" (another check was running) is never settled.
 */
export function settledKeys(run: Pick<CheckRun, "outcomes" | "stopped">, sent: readonly string[]): string[] {
  const reached = run.outcomes.filter((o) => o.skipped !== "not_checked").map(refKey);
  if (run.stopped) return reached;
  const turnedAway = new Set(run.outcomes.filter((o) => o.skipped === "not_checked").map(refKey));
  return sent.filter((k) => !turnedAway.has(k));
}
