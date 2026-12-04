/**
 * The Content pillar's routes, named once. dashboard-nav.ts builds the
 * five-item nav from them, PlanTabs draws the Plan strip from them, and the
 * tests hold the two together.
 */

/** The Content home: Needs your OK, Coming up, Post something. */
export const CONTENT_HOME = "/dashboard/content";
export const CONTENT_CREATE = "/dashboard/content/create";
/** Built by the Needs your OK lane (W1-A): linked here, no count shown until it lands. */
export const CONTENT_NEEDS_OK = "/dashboard/content/needs-ok";
export const CONTENT_CALENDAR = "/dashboard/calendar";
export const CONTENT_RESULTS = "/dashboard/content/results";
/** Console redesign: the one Plan page, the Comments queue and the LinkedIn channel page. */
export const CONTENT_PLAN = "/dashboard/content/plan";
export const CONTENT_COMMENTS = "/dashboard/content/comments";
export const CONTENT_LINKEDIN = "/dashboard/content/linkedin";
/** The pre-redesign Results page (web-page clicks only). Still renders until the Content lane redirects it. */
export const CONTENT_LEDGER = "/dashboard/content/ledger";

/**
 * The four pre-redesign planning pages, in the order the Plan strip shows them. They still render (the Content lane folds them
 * into CONTENT_PLAN); the nav's Plan entry lights for each of them.
 */
export const PLAN_HREFS = [
  "/dashboard/strategist",
  "/dashboard/content/news",
  "/dashboard/content/seasonal-events",
  "/dashboard/content/sources",
] as const;

/** Channel pages other than LinkedIn (which has its own sidebar entry): reached from Content home, so they light Home. */
export const OTHER_CHANNEL_HREFS = [
  "/dashboard/content/facebook",
  "/dashboard/content/instagram",
  "/dashboard/content/x",
  "/dashboard/content/threads",
  "/dashboard/content/tiktok",
  "/dashboard/content/whatsapp",
  "/dashboard/content/beehiiv",
] as const;

/** The two comment pages that predate Content > Comments; they light Comments. */
export const OLD_COMMENT_HREFS = ["/dashboard/content/facebook/comments", "/dashboard/content/instagram/comments"] as const;
