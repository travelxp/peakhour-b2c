/**
 * What the WordPress claim page says, as pure functions the page renders
 * (the Shopify claim page keeps its words the same way).
 *
 * ★EVERY REFUSAL SAYS WHY AND WHAT TO DO NEXT (plan W0-3). The api already
 * accepted `confirmed` on POST /v1/integrations/wordpress/claim; the page never
 * sent it, so a site that only needed a "yes" ended on "Something went wrong".
 */

/** A refusal as the page shows it. `ticket` is a link that follows `body`: its words, then the rest of the sentence. */
export interface ClaimCopy {
  title: string;
  body: string;
  ticket?: { label: string; after: string };
}

/** 409 from the api's brand guard: unsure, so it asks. `confirmed: true` clears it. */
export const NEEDS_CONFIRMATION = "INTEGRATION_NEEDS_CONFIRMATION";

/**
 * Refusals about the ACCOUNT picked, not the link: with another account to
 * pick, the page goes back to the choice instead of ending there.
 * ★`confirmed` overrides none of these (a brand mismatch is a hard stop).
 */
export const ACCOUNT_REFUSALS: readonly string[] = [
  "INTEGRATION_MISMATCH",
  "CLAIM_FORBIDDEN_ORG",
  "CLAIM_NO_BUSINESS",
  "CLAIM_ORG_HAS_SITE",
];

export interface ClaimRefusalContext {
  /** The WordPress site's host. */
  host: string;
  /** The account the merchant picked. */
  orgName: string;
  /** The brand the api compared the site with (409 `details.anchor`), when it has one. */
  anchor?: string;
  /** Whether another account on this page could still take the site. */
  hasOtherAccounts: boolean;
  /** HTTP status of the refusal; absent or 0 when no answer came back. */
  status?: number;
}

/**
 * The api's 409 before a NEW account is made from a site: a Shopify store may already be theirs (owner, 2026-12-27).
 * ★It names no store and no email, and neither may this page: the reader may not be the store's owner.
 */
export const STORE_FIRST = "CLAIM_STORE_FIRST";
export const STORE_FIRST_WORDS =
  "This website may belong to a Shopify store that already uses Peakhour. To keep both in one account, open Peakhour in your Shopify admin first, or sign in with the email you use there.";

/** Said to everybody in that state (owner, 2026-12-27): whether a trial comes depends on things this page must not reveal. */
export const SEPARATE_TRIAL_NOTE = "A separate account may not include a free trial.";

/** The claim endpoint takes owners and admins of the account, nobody else. */
export function canConnect(role: string): boolean {
  return role === "owner" || role === "admin";
}

/**
 * Refusals that pass by themselves or once the site is put right (another connect is landing; the site did not answer),
 * so the page offers "Try again". The api's sentence for each already says what to do.
 */
export const TRY_AGAIN: readonly string[] = ["CLAIM_BUSY", "CLAIM_SITE_UNPROVEN"];

/** Whether trying the same link again could end differently: no answer, throttled or a server fault. */
export function retryCanFix(code: string, status: number | undefined): boolean {
  return !status || status === 408 || status === 429 || status >= 500 || code === "PARSE_ERROR";
}

/** `details.anchor` of a claim 409, when the api sent one. */
export function anchorOf(details: unknown): string | undefined {
  const anchor = (details as { anchor?: unknown } | null | undefined)?.anchor;
  return typeof anchor === "string" && anchor ? anchor : undefined;
}

/**
 * The confirm question. Written here and not taken from the api, whose sentence
 * names the provider id ("This wordpress ...").
 */
export function confirmQuestion({ host, orgName, anchor }: Pick<ClaimRefusalContext, "host" | "orgName" | "anchor">): string {
  const compared = anchor ? ` (${anchor})` : "";
  return `We couldn't confirm ${host || "this site"} belongs to the business in ${orgName}${compared}. Is it the same business?`;
}

export function errCopy(
  code: string,
  fallback: string,
  ctx: ClaimRefusalContext,
): ClaimCopy {
  const account = ctx.orgName || "that account";
  const orAnother = ctx.hasOtherAccounts ? "Choose another account, or " : "";
  const sentence = (s: string) => (orAnother ? `${orAnother}${s[0]!.toLowerCase()}${s.slice(1)}` : s);
  switch (code) {
    case "INTEGRATION_MISMATCH":
      // ★NOT "create a new workspace": the claim always joins the account's
      //  FIRST business (api), so a new workspace there changes nothing.
      return {
        title: "That's a different business",
        body: `${ctx.host || "This site"} looks like a different business from ${ctx.anchor ?? `the one in ${account}`}, so it can't be added to ${account}. ${orAnother}`,
        ticket: { label: orAnother ? "raise a ticket" : "Raise a ticket", after: " and we'll set it up for you." },
      };
    case "CLAIM_STORE_HAS_ORDERS":
      return {
        title: "Something went wrong",
        body: "This site's store already has orders, so it can't be moved as a new business. ",
        ticket: { label: "Raise a ticket", after: "." },
      };
    case "FORBIDDEN":
      // The api's "viewers can't make changes" rule: it is about the account the
      // session is on, not the one picked here.
      return {
        title: "You can't make changes here",
        body: "Switch to an account you own or administer, then open the claim link again.",
      };
    case "CLAIM_FORBIDDEN_ORG":
      return {
        title: "No permission",
        body: `You can only connect a site to an account you own or admin. ${sentence("Ask the owner of this account to connect it.")}`,
      };
    case "CLAIM_NO_BUSINESS":
      return {
        title: "Set up a business first",
        body: `${account} has no business yet. ${sentence("Add a business to it, then open the claim link again.")}`,
      };
    case "CLAIM_ORG_HAS_SITE":
      return {
        title: "Already connected",
        body: `${account} is already connected to this site. ${sentence("Open the dashboard to see it.")}`,
      };
    case "CLAIM_ALREADY_CLAIMED":
      return { title: "Already connected", body: "This site is already linked to a Peakhour account. Sign in to that account to see it." };
    case "CLAIM_EXPIRED":
      return { title: "This link has expired", body: "Open Peakhour in your WordPress admin and select the new “Claim” link." };
    case "CLAIM_BUSY":
    case "CLAIM_SITE_UNPROVEN":
      // The api's sentence already says what to check and to try again.
      return { title: "Something went wrong", body: fallback };
    case "CLAIM_INVALID":
      return { title: "This link is incomplete", body: "Open Peakhour in your WordPress admin and select “Claim”." };
    case "CLAIM_SITE_NOT_FOUND":
      return { title: "Site not found", body: "This site is no longer available to claim. Open Peakhour in your WordPress admin and select “Claim” again." };
    default: {
      const reason = fallback.trim().replace(/[.!?]?$/, (end) => end || ".");
      const next = retryCanFix(code, ctx.status)
        ? "Reload this page to try again."
        : "Open Peakhour in your WordPress admin and select “Claim” again.";
      return { title: "Something went wrong", body: `${reason} ${next}` };
    }
  }
}
