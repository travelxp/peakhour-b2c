/**
 * Channels Hub registry — single source of truth for the
 * /dashboard/content landing page.
 *
 * Each row pairs a provider with its display surface (where to deep-link
 * when connected) and lifecycle status. Adding a new channel means
 * adding one entry here and (for `live`) creating its dashboard route at
 * `dashboardPath`.
 */

export type ChannelCategory =
  | "Newsletters"
  | "Social"
  | "Web & SEO"
  | "Ads"
  | "Messaging";

export type ChannelLifecycle = "live" | "available" | "coming_soon";

export interface ChannelConfig {
  /** Stable slug — also used as URL segment when present */
  slug: string;
  /** Display name */
  name: string;
  /** One-line description rendered in the row */
  description: string;
  /** Tab grouping */
  category: ChannelCategory;
  /**
   * Provider key — matches `int_connections.provider` so the hub can look
   * up connection state. Same as the registry name in peakhour-api.
   */
  providerKey: string;
  /** Lifecycle stage */
  status: ChannelLifecycle;
  /** Path for the per-channel dashboard. Required when `status === "live"`. */
  dashboardPath?: string;
  /** Optional logo URL — falls back to a styled initial circle if absent. */
  logoUrl?: string;
  /** Apply `dark:invert` to the logo so it stays visible on dark backgrounds (e.g. X). */
  logoInvertOnDark?: boolean;
}

const SHADCN_LOGOS = "https://deifkwefumgah.cloudfront.net/shadcnblocks/block/logos";

/**
 * Tab order on the hub. Matches the user's mental model: bring your own
 * audience first (newsletters), then earned/owned channels, then paid.
 */
export const CHANNEL_CATEGORIES: readonly ChannelCategory[] = [
  "Newsletters",
  "Social",
  "Web & SEO",
  "Ads",
  "Messaging",
] as const;

export const CHANNELS: readonly ChannelConfig[] = [
  // ── Newsletters ─────────────────────────────────────────────
  {
    slug: "beehiiv",
    name: "Beehiiv",
    description: "Auto-tag and analyze every Beehiiv send. Repurpose into social and ads.",
    category: "Newsletters",
    providerKey: "beehiiv",
    status: "live",
    dashboardPath: "/dashboard/content/beehiiv",
    logoUrl: `${SHADCN_LOGOS}/beehiiv-icon.svg`,
  },
  {
    slug: "substack",
    name: "Substack",
    description: "Publish, repurpose, and measure Substack newsletters.",
    category: "Newsletters",
    providerKey: "substack",
    status: "coming_soon",
  },
  {
    slug: "kit",
    name: "Kit (ConvertKit)",
    description: "Sync Kit broadcasts and turn them into multi-channel campaigns.",
    category: "Newsletters",
    providerKey: "kit",
    status: "coming_soon",
  },
  {
    slug: "mailchimp",
    name: "Mailchimp",
    description: "Pull Mailchimp campaigns and audiences for analysis.",
    category: "Newsletters",
    providerKey: "mailchimp",
    status: "coming_soon",
  },
  {
    slug: "ghost",
    name: "Ghost",
    description: "Sync Ghost newsletters and posts.",
    category: "Newsletters",
    providerKey: "ghost",
    status: "coming_soon",
  },

  // ── Social ──────────────────────────────────────────────────
  {
    slug: "linkedin",
    name: "LinkedIn",
    description: "Publish posts and articles, analyze reach.",
    category: "Social",
    providerKey: "linkedin_content",
    status: "live",
    dashboardPath: "/dashboard/content/linkedin",
    logoUrl: `${SHADCN_LOGOS}/linkedin-icon.svg`,
  },
  {
    slug: "x",
    name: "X (Twitter)",
    description: "Publish tweets, track impressions, manage your mentions inbox.",
    category: "Social",
    providerKey: "x",
    status: "live",
    dashboardPath: "/dashboard/content/x",
    logoUrl: `${SHADCN_LOGOS}/x-icon.svg`,
    logoInvertOnDark: true,
  },
  {
    slug: "facebook-pages",
    name: "Facebook Pages",
    description: "See how your Page is doing and everything posted on it.",
    category: "Social",
    // Virtual Meta capability — flattenMetaIntegration in lib/integrations-meta.ts
    // expands the parent `facebook` connection into per-capability rows so each
    // surface shows its own connection state.
    providerKey: "facebook_pages",
    status: "available",
    dashboardPath: "/dashboard/content/facebook",
    logoUrl: `${SHADCN_LOGOS}/facebook-icon.svg`,
  },
  {
    slug: "instagram",
    name: "Instagram",
    description: "See how your account is doing and everything posted on it.",
    category: "Social",
    providerKey: "instagram",
    status: "available",
    dashboardPath: "/dashboard/content/instagram",
    logoUrl: `${SHADCN_LOGOS}/instagram-icon.svg`,
  },
  {
    slug: "threads",
    name: "Threads",
    description: "See your profile and everything posted on it.",
    category: "Social",
    providerKey: "threads",
    status: "available",
    dashboardPath: "/dashboard/content/threads",
  },
  {
    slug: "tiktok",
    name: "TikTok",
    description: "Prepare videos and photo posts for your TikTok account.",
    category: "Social",
    providerKey: "tiktok",
    // coming_soon is the fallback for every org. The api's integrations list says `available` only for a preview org, and the Content
    // engine shows the TikTok page and the Create link only then (lib/tiktok-content-view.ts `tiktokAvailable`).
    status: "coming_soon",
    dashboardPath: "/dashboard/content/tiktok",
  },
  {
    slug: "youtube",
    name: "YouTube",
    description: "Pull video metadata and engagement for repurposing.",
    category: "Social",
    providerKey: "youtube",
    status: "coming_soon",
    logoUrl: `${SHADCN_LOGOS}/youtube-icon.svg`,
  },

  // ── Web & SEO ───────────────────────────────────────────────
  {
    slug: "wordpress",
    name: "WordPress & WooCommerce",
    description:
      "AI content + product descriptions, and a catalog-grounded assistant. One plugin covers both WordPress and WooCommerce.",
    category: "Web & SEO",
    providerKey: "wordpress",
    status: "available",
  },
  {
    slug: "shopify",
    name: "Shopify",
    description: "Pull products and blog posts for your content.",
    category: "Web & SEO",
    providerKey: "shopify",
    status: "coming_soon",
  },
  {
    slug: "google-search-console",
    name: "Google Search Console",
    description: "Surface ranking gaps and refresh opportunities.",
    category: "Web & SEO",
    providerKey: "gsc",
    status: "coming_soon",
  },

  // ── Ads ─────────────────────────────────────────────────────
  {
    slug: "meta-ads",
    name: "Meta Ads",
    description: "See, pause and activate your Facebook and Instagram campaigns.",
    category: "Ads",
    providerKey: "meta_ads",
    status: "available",
    // ★M-16: managed in the Ads hub, like LinkedIn and X. The api's
    //  seed-platform-catalog reads this path, and mongodb mig 358 applies it to
    //  existing catalogs. ⏸`status` is deliberately NOT promoted here: the Meta
    //  app is on Development access until 0-D/M-14, so Meta serves the ads API
    //  only to its own app roles — advertising it as live to every merchant
    //  would offer a channel that answers them with errors.
    dashboardPath: "/dashboard/growth/campaigns",
  },
  {
    slug: "google-ads",
    name: "Google Ads",
    // ★G-15/G19/G20: Search, Performance Max and YouTube video (Demand Gen),
    //  the three types the api creates; the catalog promises no other (the
    //  plan's G-15 row). peakhour-mongodb mig 645 writes the same words to
    //  existing catalogs, and its harness reads them from here.
    description: "Create Google Search, Performance Max and YouTube video (Demand Gen) campaigns, paused until you start them.",
    category: "Ads",
    providerKey: "google_ads",
    // ⏸`status` is NOT promoted here: going live is the owner's call after
    //  G-09's live drill. The api's seed-platform-catalog reads the path, and
    //  peakhour-mongodb mig 473 (#956, merged after this) applies it to
    //  existing catalogs, as 358 did for Meta.
    status: "coming_soon",
    dashboardPath: "/dashboard/growth/campaigns",
  },
  // Every ad channel's campaigns are listed in Growth > Campaigns and each opens its own
  // campaign page (`?channel=`) — see dashboard/ads/ads-channels.ts for the registry.
  // No page-per-platform, and no Ads hub.
  {
    slug: "linkedin-ads",
    name: "LinkedIn Ads",
    description: "Launch B2B campaigns from your repurposed posts.",
    category: "Ads",
    providerKey: "linkedin_ads",
    // LIVE: OAuth + provider are wired and the Ads hub manages the campaigns
    // Boost-to-Campaign creates. Was stale `coming_soon`, which left the row
    // without a dashboardPath — a connected org's "Manage" then fell through
    // to the integrations grid instead of the Ads hub.
    status: "live",
    dashboardPath: "/dashboard/growth/campaigns",
    logoUrl: `${SHADCN_LOGOS}/linkedin-icon.svg`,
  },
  {
    slug: "x-ads",
    name: "X Ads",
    description: "Launch and manage promoted-tweet campaigns on X.",
    category: "Ads",
    providerKey: "x_ads",
    status: "live",
    dashboardPath: "/dashboard/growth/campaigns",
    logoUrl: `${SHADCN_LOGOS}/x-icon.svg`,
    logoInvertOnDark: true,
  },

  // ── Messaging ───────────────────────────────────────────────
  {
    slug: "whatsapp",
    name: "WhatsApp Business",
    description: "Drive conversations from approved templates.",
    category: "Messaging",
    // Virtual Meta capability — see facebook-pages note above.
    providerKey: "whatsapp",
    // LIVE (WABA build): autonomous agent, Template Studio, outcome billing,
    // inbox, and analytics all shipped.
    status: "live",
    // Self-serve connect via Embedded Signup lives on its own in-app page
    // (not the generic /dashboard/integrations OAuth grid).
    dashboardPath: "/dashboard/content/whatsapp",
  },
  {
    slug: "slack",
    name: "Slack",
    description: "Receive alerts and approve content from channels.",
    category: "Messaging",
    providerKey: "slack",
    status: "coming_soon",
    logoUrl: `${SHADCN_LOGOS}/slack-icon.svg`,
  },
];

// Dev-only invariant: every `live` channel must declare a `dashboardPath`.
// The hub's Manage CTA routes to that path — without it, the button no-ops.
// (Earlier code also referenced this for an auto-redirect, since removed.)
if (process.env.NODE_ENV !== "production") {
  for (const channel of CHANNELS) {
    if (channel.status === "live" && !channel.dashboardPath) {
      throw new Error(
        `[channels.config] live channel "${channel.slug}" is missing dashboardPath`,
      );
    }
  }
}
