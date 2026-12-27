/*
 * What the integrations hub says about each connector, by catalog key. The LIST and each connector's STATUS come from
 * the catalog (publicMarketingIntegrations + badgedComingSoonKeys), never from here: this file only adds the artifact's
 * one-line description, its group, the modules it serves and the detail page it links to. A catalog key that matches
 * nothing here still gets a card (name and status from the catalog, no module tags). A plain .ts module, not a
 * "use client" one, so the server page can read it.
 */

export type HubPillar = "commerce" | "content" | "growth" | "support" | "presence";
export type HubStatus = "live" | "beta" | "soon";

export type HubItem = {
  id: string;
  name: string;
  category: string | null;
  blurb: string | null;
  status: HubStatus;
  pillars: HubPillar[];
  /** Official logo file in public/concept/logos, without the extension. */
  logo: string | null;
  /** The detail page, when one exists and can open. */
  href: string | null;
};

export type HubMeta = { category: string; blurb: string; pillars: HubPillar[]; page?: string; /** The capability record that backs this connector (what the old directory showed), when there is one. */ evidence?: string };

/** Ordered: the first pattern that matches a catalog key wins, so the ads rows come before their organic siblings. */
export const HUB_META: [RegExp, HubMeta][] = [
  [/^shopify/, { category: "Store", blurb: "Products, orders, stock and blog", pillars: ["commerce", "support", "content"] }],
  [/^whatsapp/, { category: "Messaging", blurb: "Shopper replies, COD confirmations and your Brief", pillars: ["support", "commerce"], page: "integrations.whatsapp", evidence: "integration.whatsapp" }],
  [/^google_business|^gbp/, { category: "Google", blurb: "Hours, photos, posts and reviews", pillars: ["presence"], page: "integrations.google.business.profile", evidence: "integration.google_business_profile" }],
  [/^gsc|search_console/, { category: "Google", blurb: "Searches, rankings and pages to refresh", pillars: ["presence", "growth"], page: "integrations.google.search.console" }],
  [/^google_ads/, { category: "Ads", blurb: "Search and Performance Max campaigns", pillars: ["growth"], page: "integrations.google.ads" }],
  [/^meta_ads/, { category: "Ads", blurb: "Facebook and Instagram campaigns", pillars: ["growth"], page: "integrations.meta.ads", evidence: "growth.meta_ads" }],
  [/^facebook/, { category: "Social", blurb: "Posts and insights", pillars: ["content"], page: "integrations.facebook", evidence: "integration.facebook_pages" }],
  [/^tiktok.*ads|^tiktok_ads/, { category: "Ads", blurb: "Campaigns on TikTok", pillars: ["growth"] }],
  [/^tiktok/, { category: "Social", blurb: "Videos and photo carousels", pillars: ["content"] }],
  [/^linkedin.*ads|^linkedin_ads/, { category: "Ads", blurb: "B2B campaigns", pillars: ["growth"], page: "integrations.linkedin.ads" }],
  [/^linkedin/, { category: "Social", blurb: "Posts and articles", pillars: ["content"], page: "integrations.linkedin", evidence: "integration.linkedin" }],
  [/^x_ads|^twitter_ads/, { category: "Ads", blurb: "Promoted posts", pillars: ["growth"], page: "integrations.x.ads", evidence: "growth.x_ads" }],
  [/^x(_|$)|^twitter/, { category: "Social", blurb: "Posts and impressions", pillars: ["content"], page: "integrations.x", evidence: "integration.x" }],
  [/^beehiiv/, { category: "Email", blurb: "Newsletters and analytics", pillars: ["content"], page: "integrations.beehiiv", evidence: "integration.beehiiv" }],
  [/^instagram/, { category: "Social", blurb: "Posts, reels and carousels", pillars: ["content"], page: "integrations.instagram", evidence: "integration.instagram" }],
  [/^wordpress/, { category: "Website", blurb: "Blog posts", pillars: ["content"] }],
  [/^youtube/, { category: "Video", blurb: "Shorts and videos", pillars: ["content"] }],
  [/^threads/, { category: "Social", blurb: "Posts", pillars: ["content"] }],
];

export const hubMetaFor = (key: string): HubMeta | null => HUB_META.find(([re]) => re.test(key))?.[1] ?? null;

export const HUB_FILTERS: { id: string; label: string }[] = [
  { id: "all", label: "All" },
  { id: "live", label: "Live now" },
  { id: "soon", label: "Coming soon" },
  { id: "commerce", label: "Commerce" },
  { id: "content", label: "Content" },
  { id: "growth", label: "Growth" },
  { id: "support", label: "Support" },
  { id: "presence", label: "Presence" },
];

/**
 * The status a card may show: never more than the capability record backs. A catalog "live" over a record that says
 * beta shows Beta; over a record that is not live or beta at all (planned, in development, paused) it shows Coming soon.
 * A connector with no record keeps the catalog's status. Pure, so it is tested.
 */
export function backedStatus(catalog: HubStatus, evidence: string | undefined): HubStatus {
  if (catalog === "soon" || evidence === undefined) return catalog;
  if (evidence === "live") return catalog;
  if (evidence === "beta") return "beta";
  return "soon";
}
