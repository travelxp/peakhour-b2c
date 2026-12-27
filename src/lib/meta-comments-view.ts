import { ApiError } from "@/lib/api";
import { navLabel } from "@/lib/nav-copy";
import { fmtNum } from "@/lib/number-format";

/** Plain-language rules for the Facebook and Instagram comments screens. Pure, so they can be tested without a browser. */

export type MetaCommentsPlatform = "facebook" | "instagram";

/**
 * Why the Send button is off, or null when it can send. `.length` is UTF-16 units on purpose: it is what the api's own
 * limit counts, so a reply this accepts is one the api accepts.
 */
export function replyBlocker(text: string, platform: MetaCommentsPlatform): string | null {
  const t = text.trim();
  if (!t) return "Write a reply first.";
  const max = platform === "instagram" ? 2200 : 8000;
  if (t.length > max) return `Replies are limited to ${fmtNum(max)} characters.`;
  return null;
}

export const ADMIN_ONLY = "Only an owner or admin can reply, hide or delete comments.";

const ACCOUNTS = navLabel("/dashboard/integrations");
const PERMISSION_HELP = `Meta has not given Peakhour permission for this yet. Reconnect Facebook in ${ACCOUNTS} and accept every request.`;
const REAUTH_HELP = `Your Meta connection needs to be reconnected. Do that in ${ACCOUNTS}.`;


const BY_CODE: Record<string, string> = {
  META_NOT_CONNECTED: `Connect Facebook and Instagram in ${ACCOUNTS} first.`,
  CAPABILITY_DISABLED: `This is switched off for your account in ${ACCOUNTS}.`,
  PAGE_NOT_FOUND: "That Page is not on your connection any more.",
  POST_NOT_FOUND: "That post is not on this Page, or it was deleted.",
  MEDIA_NOT_FOUND: "That post is not on this Instagram account, or it was deleted.",
  IG_NOT_FOUND: "That Instagram account is not linked to your Pages.",
  COMMENT_NOT_FOUND: "That comment is gone. It may have been deleted already.",
  NEEDS_REAUTH: REAUTH_HELP,
  CAPABILITY_SCOPE_MISSING: PERMISSION_HELP,
  META_PERMISSION_MISSING: PERMISSION_HELP,
  RATE_LIMITED: "Meta is asking us to slow down. Try again in a minute.",
  META_UNAVAILABLE: "We could not reach Meta just now. Try again in a moment.",
  FORBIDDEN: ADMIN_ONLY,
};

/** What to tell the merchant, in our words. The api's own message and Meta's are never shown. */
export function commentsErrorMessage(err: unknown, fallback: string): string {
  if (!(err instanceof ApiError)) return fallback;
  if (BY_CODE[err.code]) return BY_CODE[err.code]!;
  return err.requestId ? `${fallback} (reference ${err.requestId})` : fallback;
}
