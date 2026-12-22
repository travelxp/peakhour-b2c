/**
 * The assistant's three outcome tiles: the Shopify app's words and definitions (`OUTCOME_DEFINITIONS` in the api's `assistant-outcomes.ts`), so the app and the
 * dashboard say the same thing. Website chats only. The three are counted once each, so together they are every chat the assistant took part in.
 */
export const OUTCOME_LABELS = {
  answered: "Answered",
  handedToTeam: "Handed to your team",
  leftToConfirm: "Left to confirm",
} as const;

export const OUTCOME_SOURCE = {
  answered: "the assistant replied and your team wasn't needed",
  handedToTeam: "passed to your team, or a person took over",
  leftToConfirm: "it said it would confirm and no person followed up",
} as const;

/**
 * Website chats are the Inbox's "Website chat" filter; the Inbox opens on it from these addresses. Answered opens them all (Open); Handed to your team opens the ones still
 * waiting on a person (Needs you). Left to confirm opens its own tab on this page, where each question can be given an answer.
 */
export const ASSISTANT_CHATS_HREF = "/dashboard/inbox?tab=conversations&channel=storefront&status=open";
export const ASSISTANT_HANDED_HREF = "/dashboard/inbox?tab=conversations&channel=storefront&status=needs_you";
export const ASSISTANT_CONFIRM_HREF = "/dashboard/commerce/assistant?tab=confirm";
