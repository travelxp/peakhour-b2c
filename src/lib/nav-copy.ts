/**
 * ★THE ONE PLACE THE DASHBOARD NAVIGATION IS NAMED. Every sidebar pillar and
 * sub-link has a short merchant-readable label and a one-line description
 * (at most 80 characters) here, and nothing else in the app spells either out:
 * the sidebar, the pillar tabs, the mobile bar and the command menu all read
 * this file. `nav-copy.test.ts` fails when a nav href has no entry.
 *
 * Two maps rather than one because the same href is legitimately two things:
 * `/dashboard/content` is the Content pillar AND the Library sub-page inside
 * it. Routes, redirects and the OUTCOMES_HOME flag logic are NOT touched by
 * this file; it only supplies words.
 *
 * `aliases` are the names the screen used to carry. They stay searchable in the
 * command menu so a merchant (or a teammate) who still says "Ledger" finds it.
 */

export interface NavCopy {
  /** Short, plain-language name. */
  label: string;
  /** One line, at most {@link MAX_DESCRIPTION} characters. */
  description: string;
  /** Former or alternative names, searchable in the command menu. */
  aliases?: string[];
  /**
   * What the command menu calls it when the sidebar label alone is ambiguous ("Home" exists in four pillars:
   * "Content home"). The sidebar still shows `label`.
   */
  menuLabel?: string;
  /**
   * A page that still renders at its old route and is not in the Console sidebar any more. The entry stays so that page keeps its
   * nav-copy name and its title check until its lane turns the route into a redirect and deletes the entry. Legacy entries are
   * left out of the command menu (the new route's entry carries the old name as an alias).
   */
  legacy?: boolean;
}

export const MAX_DESCRIPTION = 80;

/**
 * The one page that lists every piece of content waiting for the merchant's OK. W1-B places it in the navigation; this file only owns its
 * route and its words, so the nav, the page title and the command menu read the same ones.
 */
export const NEEDS_OK_HREF = "/dashboard/content/needs-ok";
export const NEEDS_OK_LABEL = "Needs your OK";

/** Top-level sidebar items, keyed by href. The sidebar has four groups (Today, Grow, Store, Account), see dashboard-nav.ts. */
export const PILLAR_COPY: Record<string, NavCopy> = {
  "/dashboard/overview": {
    label: "Home",
    description: "What happened today and what needs your attention.",
    aliases: ["Overview"],
  },
  "/dashboard/inbox": {
    label: "Inbox",
    description: "Customer messages and replies in one place.",
  },
  "/dashboard/leads": {
    label: "Leads",
    description: "People who asked to hear from you, with a next step for each.",
    aliases: ["Enquiries"],
  },
  "/dashboard/content": {
    label: "Content",
    description: "Posts, pages and the plan for what gets published.",
  },
  "/dashboard/studio": {
    label: "Studio",
    description: "Make posts and ads from your real products, and approve them in one tap.",
  },
  "/dashboard/growth": {
    label: "Growth",
    description: "Ads and growth actions, with your approval and your limits.",
  },
  "/dashboard/commerce": {
    label: "Commerce",
    description: "Run your online store: products, stock, prices and shoppers.",
  },
  "/dashboard/presence": {
    label: "Presence",
    description: "Your Google listing, reviews and the changes you asked for.",
    aliases: ["Local presence", "Google Business Profile"],
  },
  "/dashboard/website/traffic": {
    label: "Website",
    description: "Visitors, Google search and the pages Peakhour publishes.",
    aliases: ["Reports"],
  },
  "/dashboard/activity": {
    label: "Activity",
    description: "Work Peakhour is doing for you right now, and what finished.",
    aliases: ["Tasks"],
  },
  "/dashboard/integrations": {
    label: "Connected accounts",
    description: "Link your store, Google, social and ad accounts.",
    aliases: ["Integrations"],
  },
  "/dashboard/drive": {
    label: "Drive",
    description: "Your images, videos, documents and brand kit.",
    aliases: ["Files"],
  },
  "/dashboard/peaks": {
    label: "Peaks",
    description: "Your Peaks balance, top-ups and what each action costs.",
  },
  "/dashboard/settings": {
    label: "Settings",
    description: "Your account, team, billing and preferences.",
  },
  // Ask is in the header (Ask or go to, Cmd+K), not the sidebar; the page stays as a deep link.
  "/dashboard/ask": {
    label: "Ask Peakhour",
    description: "Ask a question or give an instruction in plain words.",
  },
  // Still renders at its old route until the Account lane redirects it to Activity.
  "/dashboard/tasks": {
    label: "Activity",
    description: "Work Peakhour is doing for you right now, and what finished.",
    aliases: ["Tasks"],
    legacy: true,
  },
};

/**
 * The "Plan" group in the Content nav. It has no page of its own: it lights
 * for the four planning pages (see `PLAN_HREFS`), each of which keeps its own
 * entry in SUB_COPY and is a tab in the strip those pages share.
 */
export const PLAN_COPY: NavCopy = {
  label: "Plan",
  description: "What to post about: ideas, industry news, holidays and sources.",
  aliases: ["Strategy", "Planning"],
};

/** Sub-links inside a pillar, keyed by href. Entries marked `legacy` belong to a route that still renders but has left the sidebar. */
export const SUB_COPY: Record<string, NavCopy> = {
  // Inbox
  "/dashboard/inbox": {
    label: "Conversations",
    menuLabel: "Inbox",
    description: "Customer messages, with what each one is waiting on.",
  },
  "/dashboard/inbox/asks": {
    label: "What customers ask about",
    description: "The questions that keep coming up, and what to answer.",
    aliases: ["Insights", "Topics"],
  },
  "/dashboard/inbox/results": {
    label: "Support results",
    description: "How fast and how well questions are answered.",
  },

  // Leads
  "/dashboard/leads": {
    label: "Leads",
    description: "People who asked to hear from you, with a next step for each.",
  },
  "/dashboard/leads/companies": {
    label: "Companies paying attention",
    description: "Companies that keep looking at your posts, to follow up.",
    aliases: ["Company radar"],
  },

  // Content
  "/dashboard/content": {
    label: "Home",
    menuLabel: "Content home",
    description: "What needs you, what your posts earned and what went out.",
  },
  "/dashboard/content/plan": {
    label: "Plan",
    description: "What to post about: ideas, holidays, news and your own.",
    aliases: ["Strategy", "Planning", "Content plan", "Strategist", "Industry news", "Holidays & events", "Content sources"],
  },
  "/dashboard/content/create": {
    label: "Create",
    description: "Write a post, start a page, or open one of your channels.",
    aliases: ["Library", "Content Library", "All content", "Compose"],
  },
  [NEEDS_OK_HREF]: {
    label: NEEDS_OK_LABEL,
    description: "Everything waiting for your approval, in one list.",
    aliases: ["Auto-publish", "Autopilot", "Approvals"],
  },
  "/dashboard/content/comments": {
    label: "Comments",
    description: "Public comments on your posts, across every channel.",
  },
  "/dashboard/calendar": {
    label: "Calendar",
    description: "What goes out, where and when.",
    aliases: ["Publishing calendar"],
  },
  "/dashboard/content/results": {
    label: "Results",
    description: "What your published content earned: visits, leads and sales.",
    aliases: ["Ledger"],
  },
  "/dashboard/content/linkedin": {
    label: "LinkedIn",
    description: "Your LinkedIn posts, results and comments.",
  },

  // Studio. "Make" shares the pillar's href.
  "/dashboard/studio": {
    label: "Make",
    menuLabel: "Studio",
    description: "Make previews from your products, each with the reason behind it.",
    aliases: ["Ideas"],
  },
  "/dashboard/studio/shortlist": {
    label: "Shortlist",
    description: "Previews you liked, waiting to be made final.",
  },
  "/dashboard/studio/learned": {
    label: "What we've learned",
    description: "What Studio has noticed about your taste. Change or delete any of it.",
  },

  // Growth
  "/dashboard/growth": {
    label: "Home",
    menuLabel: "Growth home",
    description: "What your ads earned, what they cost and what needs you.",
    aliases: ["Growth overview", "Get started"],
  },
  "/dashboard/growth/decisions": {
    label: "Decisions",
    description: "Changes Peakhour proposes. Approve, edit or decline each.",
    aliases: ["Suggested actions"],
  },
  "/dashboard/growth/campaigns": {
    label: "Campaigns",
    description: "Your ad campaigns, their spend and what they earned.",
    aliases: ["Ads", "Ad campaigns", "Ad channels & budget", "Audiences", "Ad creatives", "Tracking"],
  },
  "/dashboard/growth/working": {
    label: "What's working",
    description: "What Peakhour has learned from your results so far.",
    aliases: ["Learning"],
  },
  "/dashboard/growth/goals": {
    label: "Goals",
    description: "What your ads are for, each goal's share and target.",
  },
  // Pre-redesign Growth routes that still render (the Growth lanes redirect them, then delete these entries).
  "/dashboard/growth/channels": {
    label: "Ad channels & budget",
    description: "Where your ads run and how much can be spent.",
    legacy: true,
  },
  "/dashboard/growth/learning": {
    label: "What's working",
    description: "What Peakhour has learned from your results so far.",
    legacy: true,
  },
  "/dashboard/growth/rules": {
    label: "Guardrails",
    description: "The limits and preferences Peakhour must follow.",
    aliases: ["Rules"],
    legacy: true,
  },
  "/dashboard/growth/start": {
    label: "Get started",
    description: "Set your goals and limits so Growth can begin.",
    aliases: ["First run"],
    legacy: true,
  },
  "/dashboard/ads": {
    label: "Ad campaigns",
    description: "Create and manage your ad campaigns yourself.",
    legacy: true,
  },

  // Commerce
  "/dashboard/commerce": {
    label: "Home",
    menuLabel: "Commerce home",
    description: "Your store at a glance and what Peakhour did for it.",
    aliases: ["Store overview", "Command Center", "Commerce Command Center", "Sales channels", "Channels"],
  },
  "/dashboard/commerce/products": {
    label: "Products",
    description: "Your product listings, titles and descriptions.",
    aliases: ["Catalog"],
  },
  "/dashboard/commerce/stock": {
    label: "Stock",
    description: "What is in stock, what is low and what is running out.",
    aliases: ["Inventory"],
  },
  "/dashboard/commerce/pricing": {
    label: "Pricing",
    description: "Prices and discounts, with suggestions you can approve.",
  },
  "/dashboard/commerce/reviews": {
    label: "Product reviews",
    description: "Reviews of your products to read, answer and show off.",
    aliases: ["Reviews"],
  },
  "/dashboard/commerce/assistant": {
    label: "Shopper assistant",
    description: "The chat helper that answers shoppers on your store.",
    aliases: ["Assistant", "Assistant answers", "Knowledge base"],
  },
  "/dashboard/commerce/carts": {
    label: "Abandoned carts",
    description: "Follow up with shoppers who left without buying.",
    aliases: ["Win back carts", "Win-back"],
  },
  "/dashboard/commerce/promos": {
    label: "Promo messages",
    description: "Send an offer or announcement to your customers.",
    aliases: ["Broadcasts"],
  },
  // Pre-redesign Commerce routes that still render.
  "/dashboard/commerce/channels": {
    label: "Sales channels",
    description: "The storefronts and marketplaces connected to Peakhour.",
    aliases: ["Channels"],
    legacy: true,
  },
  "/dashboard/commerce/autopilot": {
    label: "Auto-merchandising",
    description: "Let Peakhour reorder, retitle and promote products for you.",
    aliases: ["Autopilot", "Commerce Autopilot"],
    legacy: true,
  },
  "/dashboard/commerce/catalog": {
    label: "Products",
    description: "Your product listings, titles and descriptions.",
    aliases: ["Catalog"],
    legacy: true,
  },
  "/dashboard/commerce/inventory": {
    label: "Stock",
    description: "What is in stock, what is low and what is running out.",
    aliases: ["Inventory"],
    legacy: true,
  },
  "/dashboard/commerce/knowledge": {
    label: "Assistant answers",
    description: "Facts and policies the shopper assistant answers from.",
    aliases: ["Knowledge base"],
    legacy: true,
  },
  "/dashboard/commerce/win-back": {
    label: "Abandoned carts",
    description: "Follow up with shoppers who left without buying.",
    aliases: ["Win back carts", "Win-back"],
    legacy: true,
  },
  "/dashboard/commerce/broadcasts": {
    label: "Promo messages",
    description: "Send an offer or announcement to your customers.",
    aliases: ["Broadcasts"],
    legacy: true,
  },

  // Presence
  "/dashboard/presence": {
    label: "Home",
    menuLabel: "Presence home",
    description: "How your Google listing is doing and what needs you.",
  },
  "/dashboard/presence/listing": {
    label: "Listing",
    description: "Your name, hours, photos and links on Google.",
  },
  "/dashboard/presence/reviews": {
    label: "Reviews",
    menuLabel: "Google reviews",
    description: "Google reviews to answer, and how to get more.",
  },
  "/dashboard/presence/requests": {
    label: "Requests",
    description: "Changes you asked Google for, and where each stands.",
  },

  // Website
  "/dashboard/website/traffic": {
    label: "Traffic",
    menuLabel: "Website traffic",
    description: "Visitors, where they came from and what they did.",
    aliases: ["Web Analytics", "Google Analytics"],
  },
  "/dashboard/website/search": {
    label: "Google search",
    description: "How your site appears in Google results and which queries.",
    aliases: ["Search Console"],
  },
  "/dashboard/website/pages": {
    label: "Web pages",
    description: "Pages Peakhour writes and publishes for your business.",
    aliases: ["Pages"],
  },
  // Pre-redesign routes that still render.
  "/dashboard/pages": {
    label: "Web pages",
    description: "Pages on your website that Peakhour writes and keeps fresh.",
    aliases: ["Pages"],
    legacy: true,
  },
  "/dashboard/insights/analytics": {
    label: "Website traffic",
    description: "Visitors, where they came from and what they did.",
    aliases: ["Web Analytics", "Google Analytics"],
    legacy: true,
  },
  "/dashboard/insights/search-console": {
    label: "Google search",
    description: "How your site appears in Google results and which queries.",
    aliases: ["Search Console"],
    legacy: true,
  },

  // Pre-redesign Content routes that still render (Plan, Results and Comments replace them).
  "/dashboard/content/sources": {
    label: "Content sources",
    description: "Sites and feeds Peakhour reads to ground what it writes.",
    aliases: ["Sources"],
    legacy: true,
  },
  "/dashboard/content/news": {
    label: "Industry news",
    description: "News in your field that you can react to or write about.",
    aliases: ["News Desk"],
    legacy: true,
  },
  "/dashboard/strategist": {
    label: "Content plan",
    description: "The topics and angles Peakhour plans to cover next.",
    aliases: ["Strategist"],
    legacy: true,
  },
  "/dashboard/content/ledger": {
    label: "Results",
    description: "What your published content earned: visits, leads and sales.",
    aliases: ["Ledger"],
    legacy: true,
  },
  "/dashboard/content/seasonal-events": {
    label: "Holidays & events",
    description: "Seasonal moments Peakhour should plan content around.",
    aliases: ["Seasonal Events"],
    legacy: true,
  },
  "/dashboard/studio/library": {
    label: "Library",
    description: "What you've made, and the product photos Studio uses.",
    legacy: true,
  },

  // Settings
  "/dashboard/settings": {
    label: "General",
    menuLabel: "Settings",
    description: "Business name, brand and the basics of your account.",
  },
  "/dashboard/settings/team": {
    label: "Team",
    description: "Invite teammates and choose what each can do.",
  },
  "/dashboard/settings/autonomy": {
    label: "Autonomy",
    description: "How much each part of Peakhour may do without asking, and its limits.",
    aliases: ["Guardrails", "Rules", "Emergency stop", "Autopilot"],
  },
  "/dashboard/settings/billing": {
    label: "Billing",
    description: "Your subscription, invoices and payment method.",
  },
  "/dashboard/settings/preferences": {
    label: "Preferences",
    description: "Notifications, language and how Peakhour behaves for you.",
  },
  "/dashboard/settings/whatsapp": {
    label: "Peakhour on WhatsApp",
    description: "Chat with Peakhour yourself on WhatsApp.",
  },
  "/dashboard/settings/tickets": {
    label: "Support tickets",
    description: "Questions and bug reports you sent us, and our replies.",
    aliases: ["Tickets"],
  },
};

/** Pillar label, or `fallback` for an href with no entry. */
export function pillarLabel(href: string, fallback: string): string {
  return PILLAR_COPY[href]?.label ?? fallback;
}

/** Sub-link label, or `fallback` for an href with no entry. */
export function subLabel(href: string, fallback: string): string {
  return SUB_COPY[href]?.label ?? fallback;
}

/**
 * The copy for any nav destination, pillar first, then sub-link. Surfaces
 * outside the sidebar (error pages, the 404, page intros) read names from
 * here, so a page is never called one thing in the nav and another on its
 * own error screen.
 */
export function navCopy(href: string): NavCopy | undefined {
  return PILLAR_COPY[href] ?? SUB_COPY[href];
}

/** Merchant-facing name for a nav destination. Throws for an unknown href,
 *  so an error page or link cannot ship with an invented name. */
export function navLabel(href: string): string {
  const copy = navCopy(href);
  if (!copy) throw new Error(`nav-copy has no entry for ${href}`);
  return copy.label;
}
