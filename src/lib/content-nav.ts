/**
 * The Content pillar's routes, named once. dashboard-nav.ts builds the
 * five-item nav from them, the Plan page lists them, and the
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

/**
 * The channel pages, in the order the sidebar's Channels group lists them (Content > Channels). Each is a page of its own under
 * /dashboard/content/<key>; `provider` is the `int_connections.provider` whose connection makes the entry show (Facebook and Instagram
 * arrive as capability rows of one Meta connection, flattened by `flattenMetaIntegration`).
 */
export const CHANNEL_PAGES = [
  { key: "linkedin", name: "LinkedIn", href: "/dashboard/content/linkedin", provider: "linkedin_content" },
  { key: "instagram", name: "Instagram", href: "/dashboard/content/instagram", provider: "instagram" },
  { key: "facebook", name: "Facebook", href: "/dashboard/content/facebook", provider: "facebook_pages" },
  { key: "threads", name: "Threads", href: "/dashboard/content/threads", provider: "threads" },
  { key: "x", name: "X", href: "/dashboard/content/x", provider: "x" },
  { key: "tiktok", name: "TikTok", href: "/dashboard/content/tiktok", provider: "tiktok" },
  { key: "whatsapp", name: "WhatsApp", href: "/dashboard/content/whatsapp", provider: "whatsapp" },
  { key: "beehiiv", name: "Newsletter", href: "/dashboard/content/beehiiv", provider: "beehiiv" },
] as const;
export type ChannelPageKey = (typeof CHANNEL_PAGES)[number]["key"];

/** "+ Connect a channel" in the sidebar's Channels group: Connected accounts is where every channel is connected. */
export const CONNECT_A_CHANNEL = "/dashboard/integrations";

/** Channel pages by href prefix, so a sub-page of a channel (a post, a comments page) still lights its entry. */
export const CHANNEL_HREFS: readonly string[] = CHANNEL_PAGES.map((c) => c.href);

/** The two comment pages that predate Content > Comments; they light Comments. */
export const OLD_COMMENT_HREFS = ["/dashboard/content/facebook/comments", "/dashboard/content/instagram/comments"] as const;
