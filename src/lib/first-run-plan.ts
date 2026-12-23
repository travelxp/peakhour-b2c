import type { FirstRunDraftResponse } from "@/lib/api/growth-v2";
import { OUTCOME_UNIT, formatMoney } from "@/lib/growth-v2-figure";
import { chosenLines, lineOffer, lineShares, lineTarget, parseAmount, resolveTarget, selectedOffer, type FirstRunAnswers } from "@/lib/growth-v2-firstrun";
import { fmtNum } from "@/lib/number-format";

/**
 * The two sentences of "Your first plan" that are worked out from the answers (Growth › Get started): what the plan would cost at most,
 * and what that buys IF EVERY RESULT COSTS THE MOST THE MERCHANT NAMED. Both are the merchant's own numbers divided, nothing predicted.
 *
 * ★A LOWER BOUND, SAID AS "ABOUT" AND "IF": the target is a ceiling on cost per result, so at that cost the ceiling buys this many and at any lower
 * cost it buys more. ★NO ESTIMATE FOR A GOAL MEASURED BY RETURN (ROAS): a return is not a count, so it is left out, never shown as 0.
 * ★NO ESTIMATE UNTIL EVERY NUMBER IT RESTS ON IS READABLE (a ceiling, a share, a target): a half-typed box is not an estimate of anything.
 */
/** The apps by their own names (Meta acts nowhere on this page: the ads run on Instagram and Facebook). */
export const PLAN_CHANNEL_NAME: Record<string, string> = { meta: "Instagram and Facebook", google_ads: "Google", linkedin: "LinkedIn", x: "X", tiktok: "TikTok" };
/** The official logos beside a channel's row. */
export const PLAN_CHANNEL_LOGOS: Record<string, string[]> = { meta: ["instagram", "facebook"], google_ads: ["google_search"], linkedin: ["linkedin"], x: ["x"], tiktok: ["tiktok"] };
export const planChannelName = (platform: string): string => PLAN_CHANNEL_NAME[platform] ?? platform;

export interface OutcomeEstimate {
  /** "about 100 orders and 14 leads", or undefined when there is nothing honest to say. */
  words: string | undefined;
}

const plural = (n: number, one: string, many: string) => (n === 1 ? `${n} ${one}` : `${fmtNum(n)} ${many}`);

export function outcomeEstimate(draft: FirstRunDraftResponse, answers: FirstRunAnswers): OutcomeEstimate {
  const ceiling = parseAmount(answers.ceiling);
  if (ceiling === undefined) return { words: undefined };
  const parts: string[] = [];
  const lines = chosenLines(draft, answers);
  if ((draft.lines ?? []).length > 0) {
    if (lines.length === 0) return { words: undefined };
    const shares = lineShares(draft, answers);
    for (const l of lines) {
      const offer = lineOffer(l, answers);
      const resolved = lineTarget(l, answers);
      const share = shares[l.id];
      // one unreadable number and the sentence is not said at all: a plan of two goals must not read as one
      if (!offer || !resolved || share === undefined) return { words: undefined };
      if (resolved.target.kind !== "cost_per_outcome") continue;
      const n = Math.floor((ceiling * share) / 100 / resolved.target.value);
      parts.push(plural(n, OUTCOME_UNIT[offer.kind].one, OUTCOME_UNIT[offer.kind].many));
    }
  } else {
    const offer = selectedOffer(draft, answers);
    const resolved = resolveTarget(offer, answers);
    if (!offer || !resolved) return { words: undefined };
    if (resolved.target.kind === "cost_per_outcome") {
      const n = Math.floor(ceiling / resolved.target.value);
      parts.push(plural(n, OUTCOME_UNIT[offer.kind].one, OUTCOME_UNIT[offer.kind].many));
    }
  }
  if (parts.length === 0) return { words: undefined };
  return { words: `about ${parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`}` };
}

/** The confirm box's sentence: the most it may spend and where. Only the channels the plan would actually use. */
export function confirmSentence(draft: FirstRunDraftResponse, answers: FirstRunAnswers): { amount: string; channels: string } | undefined {
  const ceiling = parseAmount(answers.ceiling);
  if (ceiling === undefined) return undefined;
  // one api channel, two apps: the sentence names each app, as the design does ("Instagram, Facebook, Google and LinkedIn")
  const apps = (platform: string) => (platform === "meta" ? ["Instagram", "Facebook"] : [planChannelName(platform)]);
  const connected = draft.channels.filter((c) => c.connected);
  const all = (connected.length > 0 ? connected : draft.channels).flatMap((c) => apps(c.platform));
  const channels = all.length <= 1 ? (all[0] ?? "your channels") : `${all.slice(0, -1).join(", ")} and ${all[all.length - 1]}`;
  return { amount: formatMoney(ceiling, draft.currency ?? ""), channels };
}
