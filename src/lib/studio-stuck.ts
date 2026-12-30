// ★Imports nothing: the Shortlist and batch pages price with it, and must not take the Make page's copy along.

/**
 * Words that were opened and did not fit as live text in the space there was: the api says both `needsReset` and why. ★Nothing is paid to set them again (the words are
 * open already), and no full-quality picture can be made until the merchant types shorter ones, which is free.
 */
export function wordsStuck(ad: { needsReset: boolean; finalRefused?: { code: string } | null } | null | undefined): boolean {
  return !!ad?.needsReset && ad.finalRefused?.code === "AD_WORDS_TOO_LONG";
}
