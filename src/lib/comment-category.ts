/**
 * The two kinds of comment the Comments queue sets apart: a buying question and a complaint (console redesign, content-comments chips).
 *
 * DETERMINISTIC AND FREE, like the api's own comment-lead detector: a short phrase list, no model, nothing sent anywhere. The lists are DELIBERATELY NARROW, because a comment
 * wrongly called a complaint or a sale costs more than one left unlabelled: an unlabelled comment is still in the queue, just under "All". English phrases only; a comment in
 * another language is not labelled. X's own sentiment read counts too: a mention it called negative is a complaint.
 */
export type CommentCategory = "buying" | "complaint";

const BUYING: readonly RegExp[] = [
  /\bhow much\b/i,
  /\bprice(s|d)?\b/i,
  /\bpricing\b/i,
  /\bcost(s)?\b.*\?/i,
  // "do you deliver to Pune?" is a question a saved reply answers, not a sale: only what asks to buy or for a made-to-order job counts
  /\bdo you (do|have|offer|sell|make)\b/i,
  /\bcan (i|we) (buy|order|get|book)\b/i,
  /\bwhere (can|do) (i|we) (buy|order|get)\b/i,
  /\b(bulk|wholesale|corporate) (order|orders|gift|gifts|pricing|rates?)\b/i,
  /\bdm me\b/i,
  /\bavailab(le|ility)\b/i,
  /\bquote\b/i,
];

const COMPLAINT: readonly RegExp[] = [
  /\b(broken|cracked|damaged|leaked|leaking|spoiled|expired|stale|rotten|defective|faulty)\b/i,
  /\b(never|not|haven'?t|hasn'?t|didn'?t) (arrived|received|delivered|got|come|shown up)\b/i,
  /\b(wrong|missing) (item|order|product|size|colour|color)\b/i,
  /\brefund\b/i,
  /\b(disappointed|disappointing|unhappy|terrible|worst|awful|horrible|poor quality|rip ?off|scam|fraud)\b/i,
  /\bnot (happy|satisfied|worth)\b/i,
  /\bcomplain(t|ing)?\b/i,
];

/** The category of a comment, or null. A complaint outranks a buying phrase in the same comment ("how much is the refund"), since an unhappy customer should be answered first. */
export function categoryOf(text: string, sentiment?: "positive" | "neutral" | "negative" | null): CommentCategory | null {
  const t = text.trim();
  if (sentiment === "negative") return "complaint";
  if (t === "") return null;
  if (COMPLAINT.some((r) => r.test(t))) return "complaint";
  if (BUYING.some((r) => r.test(t))) return "buying";
  return null;
}

export const CATEGORY_LABEL: Record<CommentCategory, string> = { buying: "Buying questions", complaint: "Complaints" };
export const CATEGORY_WORD: Record<CommentCategory, string> = { buying: "Buying question", complaint: "Complaint" };
