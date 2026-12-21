import type { PostCheckBand, PostCheckChannel, PostCheckResult } from "@/lib/api/content";

/**
 * The pure half of the post check on Content > Create (no React, so the rules are tested): which channels are checked, the words for a score, the tone choices,
 * and what happens to a rewrite that comes back after the merchant kept typing.
 *
 * ★ONE ENGINE FOR EVERY CHANNEL. The check and the rewrites are the api's (`/v1/content/check`, `/v1/content/rewrite`); this page adds no per-channel rule, only the
 * list of Create's text channels that the api checks.
 */

export const CHECK_MIN_CHARS = 20;
/** How long the merchant stops typing before the (free) check runs. */
export const CHECK_DEBOUNCE_MS = 600;

const CHECKED: readonly string[] = ["linkedin", "instagram", "facebook", "x", "threads"];

/** The api's name for a Create channel, or null when the channel is not a text post (a blog article is written and checked on its own terms). */
export function checkChannelOf(platform: string): PostCheckChannel | null {
  return CHECKED.includes(platform) ? (platform as PostCheckChannel) : null;
}

export const BAND_WORD: Record<PostCheckBand, string> = { strong: "Strong", fair: "Fair", weak: "Needs work" };

/** The rewrites a merchant can ask for, with the rewrite op each one is. `needsFixes`: the rewrite is told the points the check found, so it has none to run without them. */
export const REWRITE_ACTIONS = [
  { key: "improve", label: "Improve", op: "improve", needsFixes: true, asks: "Improve this post?", does: "Rewrites it to fix the points above, keeping your message, numbers and names." },
  { key: "shorten", label: "Shorten", op: "shorten", needsFixes: false, asks: "Shorten this post?", does: "Cuts it to about two thirds, keeping the point." },
  { key: "expand", label: "Expand", op: "lengthen", needsFixes: false, asks: "Expand this post?", does: "Adds real detail, about 40% longer, within the channel's limit." },
  { key: "tone", label: "Change tone", op: "tone", needsFixes: false, asks: "Change the tone of this post?", does: "Rewrites it in the tone you pick." },
] as const;
export type RewriteActionKey = (typeof REWRITE_ACTIONS)[number]["key"];

/** The tone presets the api knows (`targetTone`), in the words the merchant sees. */
export const TONES = [
  { key: "punchier", label: "Punchier" },
  { key: "warmer", label: "Warmer" },
  { key: "formal", label: "More formal" },
  { key: "storytelling", label: "Storytelling" },
] as const;
export type ToneKey = (typeof TONES)[number]["key"];

/** Improve is told the points the check found, as the api takes them: short sentences, the most valuable first. */
export function fixesOf(check: PostCheckResult | undefined): string[] {
  return check ? check.suggestions.slice(0, 5) : [];
}

/**
 * What a rewrite that has come back does to the box. The merchant may type while it runs, so:
 *  - `same`: the rewrite is the text already there, or the very text that was sent: nothing to replace, and the merchant is told so.
 *  - `stale`: the box is no longer the text that was sent: it is NOT overwritten (their typing is theirs); the rewrite is offered, never applied silently.
 *  - `apply`: the box still holds what was sent: the rewrite replaces it, with Undo.
 */
export function outcomeOf(sent: string, current: string, rewritten: string): "apply" | "stale" | "same" {
  if (rewritten.trim() === current.trim() || rewritten.trim() === sent.trim()) return "same";
  return current === sent ? "apply" : "stale";
}

/** "412 to 268 characters (35% shorter)": the change in numbers, so the merchant can see what happened. */
export function changeLine(before: string, after: string): string {
  const a = before.trim().length;
  const b = after.trim().length;
  if (a === 0 || a === b) return `${b.toLocaleString("en-US")} characters`;
  const pct = Math.round((Math.abs(b - a) / a) * 100);
  return `${a.toLocaleString("en-US")} to ${b.toLocaleString("en-US")} characters${pct > 0 ? ` (${pct}% ${b > a ? "longer" : "shorter"})` : ""}`;
}
