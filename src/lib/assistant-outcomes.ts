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

/** Website chats are the Inbox's "Website chat" filter; the Inbox opens on it from this address. */
export const ASSISTANT_CHATS_HREF = "/dashboard/inbox?tab=conversations&channel=storefront";
