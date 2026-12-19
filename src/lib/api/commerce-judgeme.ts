/**
 * Judge.me on the Reviews page (CM-JUDGEME): the api's state read (`GET /v1/commerce/reviews/judgeme`), the generic integrations routes that connect and
 * disconnect it, and the sentences the card and banner say. Pure: the hooks are `@/hooks/use-judgeme`.
 */
export type JudgeMeProblem = "token_rejected" | "no_store" | "not_found" | "rate_limited" | "error";

export interface JudgeMeState {
  /** The active store is a Shopify store with a known domain, so Judge.me can be connected for it. */
  available: boolean;
  shopDomain: string | null;
  connected: boolean;
  lastSyncAt: string | null;
  /** A full read of a big shop is still going over several hourly ticks. */
  reading: boolean;
  problem: JudgeMeProblem | null;
  pausedUntil: string | null;
}

export const judgemePaths = {
  state: "/v1/commerce/reviews/judgeme",
  connect: "/v1/commerce/reviews/judgeme/connect",
  disconnect: "/v1/commerce/reviews/judgeme",
} as const;

export const JUDGEME_TOKEN_HELP = "In Judge.me, open Settings, then Integrations, then View API tokens, and copy the Private API token.";

/** The banner sentence for a problem, or null when there is none. `when` is the already-formatted resume time. */
export function judgemeProblemSentence(problem: JudgeMeProblem | null, when?: string | null): string | null {
  switch (problem) {
    case "token_rejected":
      return "Judge.me turned down the token, so new reviews are not being read. Paste the Private API token again to reconnect.";
    case "no_store":
      return "None of your stores matches this Judge.me shop, so no reviews are being read. Disconnect and connect Judge.me from the right store.";
    case "not_found":
      return "Judge.me does not know this shop any more, so no reviews are being read. Paste the Private API token again to reconnect.";
    case "rate_limited":
      return `Judge.me asked us to slow down. Reading resumes${when ? ` around ${when}` : " in a little while"}.`;
    case "error":
      return "Peakhour couldn't read your Judge.me reviews on the last try. It tries again every hour.";
    default:
      return null;
  }
}

/** The one line a healthy connection shows. */
export function judgemeStatusLine(s: Pick<JudgeMeState, "lastSyncAt" | "reading">, when?: string | null): string {
  if (s.reading) return "Judge.me is connected. Reading your older reviews now; they appear over the next few hours.";
  return s.lastSyncAt ? `Judge.me is connected. Reviews are read every hour; last read ${when ?? "recently"}.` : "Judge.me is connected. The first read runs within the hour.";
}

/** A pasted token, trimmed; null when it is empty or has a space or a line break inside (not a token). */
export function cleanToken(raw: string): string | null {
  const t = raw.trim();
  return t.length >= 8 && t.length <= 512 && !/\s/.test(t) ? t : null;
}
