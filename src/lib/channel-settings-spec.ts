/**
 * Every setting each ad channel offers, in one typed file (Blueprint CA-9, MAP rule E14).
 *
 * The plan page ("Every channel setting") and the Settings tab of a running campaign both render from this list, so a channel's settings
 * are described once. A row says what the setting is, what Peakhour starts it at when the plan does not decide it, what else the channel
 * offers, and whether the channel locks it after start or re-optimises when it changes.
 *
 * RETIRED OPTIONS ARE NEVER OFFERED (rule E14): Meta detailed-targeting exclusions, the Instagram Explore placement and Google Search
 * language targeting. `RETIRED_OPTIONS` lists them so a test can prove no row offers one. A channel that has retired a setting shows a
 * `not_offered` row that says why, instead of an editable control.
 */

import type { ChannelKey } from "@/lib/channel-catalogue";

export type SettingsChannelKey = "meta" | "google" | "linkedin" | "x" | "tiktok";

/** `locked`: the channel will not allow a change once it runs. `learning`: changing it restarts the channel's learning for about a week. `check`: confirm against the channel's docs before building. */
export type SettingFlag = "locked" | "learning" | "check";

/** `editable`: the merchant may change it. `not_offered`: the channel does not offer it for this campaign type (read-only, says why). `read_only`: shown for information. */
export type SettingAvailability = "editable" | "not_offered" | "read_only";

/** The plan fields a row can take its value from. Anything else starts at `start`. */
export type PlanBinding = "objective" | "budget" | "dates" | "locations" | "ageRange" | "landingUrl" | "name";

export interface SettingRow {
  key: string;
  label: string;
  /** What Peakhour starts this at when the plan does not decide it. */
  start: string;
  /** What else the channel offers. */
  also?: string;
  flags?: SettingFlag[];
  availability?: SettingAvailability;
  /** For `not_offered` rows: why. */
  reason?: string;
  /** Take the value from the plan when the plan has one. */
  binds?: PlanBinding;
  /** Where to go instead of an inline control ("Ad creatives", "Tracking"). */
  link?: { label: string; href: string };
  /** What the channel accepts after start for a running campaign: `true` when the per-channel endpoint Peakhour calls today can write it. */
  writable?: boolean;
}

export interface SettingGroup {
  title: string;
  rows: SettingRow[];
}

export interface ChannelSettingsSpec {
  key: SettingsChannelKey;
  /** The tab label: apps, not companies. */
  label: string;
  /** Catalogue keys whose logos stand beside the label. */
  logos: ChannelKey[];
  /** The channel's own ad manager, for "Change in <name>". */
  manager: string;
  /** False for a channel Peakhour cannot create on yet (TikTok): the tab lists what it will have. */
  available: boolean;
  groups: SettingGroup[];
}

/** Options a channel retired. A test fails when any row offers one. */
export const RETIRED_OPTIONS: ReadonlyArray<{ channel: SettingsChannelKey; label: RegExp }> = [
  { channel: "meta", label: /detailed.targeting.exclusion|exclude.*(interest|behaviou?r)/i },
  { channel: "meta", label: /explore/i },
  { channel: "google", label: /search.*language targeting|language targeting.*search/i },
];

const LEARN: SettingFlag[] = ["learning"];
const LOCK: SettingFlag[] = ["locked"];
const CHECK: SettingFlag[] = ["check"];

function row(key: string, label: string, start: string, o: Partial<SettingRow> = {}): SettingRow {
  return { key, label, start, availability: "editable", ...o };
}
function notOffered(key: string, label: string, start: string, reason: string): SettingRow {
  return { key, label, start, availability: "not_offered", reason };
}

const META: ChannelSettingsSpec = {
  key: "meta",
  label: "Instagram and Facebook",
  logos: ["instagram", "facebook"],
  manager: "Meta Ads Manager",
  available: true,
  groups: [
    {
      title: "Campaign",
      rows: [
        row("objective", "Objective", "Sales", { binds: "objective", also: "Awareness, Traffic, Engagement, Leads, App promotion", flags: LOCK }),
        row("buying_type", "Buying type", "Auction", { also: "Reach and frequency, for fixed reach", flags: LOCK }),
        row("budget", "Budget", "Lifetime, shared by Meta across ad sets", { binds: "budget", also: "Daily; or set per ad set, with a minimum and maximum per ad set", writable: true }),
        row("bid_strategy", "Bid strategy", "Cost per result goal", { also: "Highest volume, bid cap, or minimum return on ad spend" }),
        row("spend_limit", "Campaign spending limit", "None", { also: "The plan's total is enforced by Peakhour" }),
        row("special_category", "Special ad category", "From your advertising declaration", { also: "Housing, employment, financial products, politics and gambling limit targeting", link: { label: "Declaration", href: "/dashboard/settings" } }),
        row("ab_test", "A/B test", "Off", { also: "Test creative, audience or placement against each other" }),
      ],
    },
    {
      title: "Ad set",
      rows: [
        row("conversion_location", "Conversion location", "Website", { also: "Website and app, Messenger, WhatsApp, Instagram Direct, instant form, calls, shop", flags: LOCK }),
        row("pixel_event", "Pixel and event", "Your dataset · Purchase", { also: "Orders are also sent from your store daily", flags: LEARN }),
        row("optimise_for", "Optimise for", "Conversions", { also: "Value of conversions, landing page views, link clicks, reach, impressions", flags: LEARN }),
        row("attribution", "Attribution", "7-day click or 1-day view", { also: "1-day click, 7-day click, 1-day engaged view" }),
        row("schedule", "Schedule", "The plan's dates", { binds: "dates", also: "Run ads on a schedule (only with a lifetime budget)", writable: true }),
        row("audience", "Audience", "Advantage+ audience on, with your suggestions", { also: "Suggestions from Who sees it; leave out recent buyers", flags: LEARN }),
        row("locations", "Locations", "The plan's places", { binds: "locations", also: "Countries, regions, cities with a radius, postcodes, dropped pins; include or exclude", writable: true }),
        row("age_gender_language", "Age, gender, languages", "From the plan", { binds: "ageRange", also: "With Advantage+ audience, age and gender are suggestions; the minimum age is a hard limit", writable: true }),
        // Meta no longer allows excluding detailed targeting: shown as not offered, never as an editable exclusion.
        row("detailed_targeting", "Detailed targeting", "Interests, behaviours, demographics", { also: "Meta no longer allows excluding them; exclude a custom audience instead" }),
        row("placements", "Placements", "Feeds, Stories, Reels, Marketplace, search results", { also: "Advantage+ placements lets Meta use all of them. Messenger, Threads, WhatsApp Status and Audience Network are set by Where it runs" }),
        row("devices", "Devices", "All mobile and desktop", { also: "By device, operating system, Wi-Fi only" }),
        notOffered("frequency_cap", "Frequency cap", "Not offered for Sales", "Meta allows a cap only with the Awareness objective (reach)."),
        { key: "advantage_status", label: "Advantage+ status", start: "Not Advantage+", availability: "read_only", reason: "Meta marks a campaign Advantage+ when its budget, audience and placements are all Advantage+." },
      ],
    },
    {
      title: "Ads",
      rows: [
        row("format", "Format", "Single image or video, carousel, flexible", { also: "Collection, Advantage+ catalog ads, instant form, click to message, partnership ads", link: { label: "Ad creatives", href: "/dashboard/growth/campaigns/creatives" } }),
        row("text", "Text", "Primary texts, headlines and descriptions from your approved ads", { also: "Up to 5 of each; Meta mixes them" }),
        row("button_link", "Button and link", "Shop now · the landing page", { binds: "landingUrl", also: "Display link and URL parameters; every Peakhour link is tagged" }),
        row("enhancements", "Creative enhancements", "Each enhancement can be turned on or off", {}),
        row("instant_form_catalog", "Instant form and catalog", "Not used", { also: "An instant form comes with the Leads objective; a product catalog with Sales and a Meta catalog" }),
      ],
    },
  ],
};

const GOOGLE: ChannelSettingsSpec = {
  key: "google",
  label: "Google",
  logos: ["google_search", "google_shopping"],
  manager: "Google Ads",
  available: true,
  groups: [
    {
      title: "Campaign",
      rows: [
        row("campaign_type", "Campaign type", "Search and Shopping", { also: "Performance Max, Demand Gen, Video, Display, App (see below)", flags: LOCK }),
        row("conversion_goals", "Conversion goals", "Purchase only, for these campaigns", { also: "The account default goals; new-customer acquisition: off, bid higher for new customers, or new customers only" }),
        row("budget", "Budget", "Average daily", { binds: "budget", also: "A shared budget across campaigns", writable: true }),
        row("dates", "Start and end", "The plan's dates", { binds: "dates", writable: true }),
        row("bidding", "Bidding", "Maximise conversions, target cost per action", { also: "Maximise conversion value with a target return, maximise clicks, target impression share, manual CPC", flags: LEARN, writable: true }),
        row("networks", "Networks", "Google Search, not search partners, not Display", { writable: true }),
        row("locations", "Locations", "The plan's places", { binds: "locations", also: "Countries, regions, cities, postcodes, radius; include or exclude; people in, or regularly in, these places" }),
        // Google retired manual language targeting for Search: shown as not offered.
        notOffered("languages", "Languages", "Not offered for Search", "Google retired manual language targeting for Search and matches the searcher's language."),
        row("ad_schedule", "Ad schedule", "All hours", { also: "Hours by day of week, with a bid change per slot" }),
        row("devices", "Devices", "All devices", { also: "Bid changes for mobile, desktop and tablet" }),
        row("audience_segments", "Audience segments", "Observe the audiences from Who sees it", { also: "Target or observe; your data, in-market, affinity, custom segments, life events; exclusions" }),
        row("brand_exclusions", "Brand exclusions", "None", { also: "Keep ads off searches for chosen brands" }),
        row("tracking", "Tracking", "A final URL suffix with campaign tags", { also: "Tracking template and custom parameters", link: { label: "Tracking", href: "/dashboard/growth/campaigns/tracking" } }),
        row("experiments", "Experiments", "None", { also: "Custom experiments and ad variations" }),
      ],
    },
    {
      title: "Search campaign",
      rows: [
        row("ai_max", "AI Max", "Off", { also: "Search-term matching, text customisation, final URL expansion, each with its own switch" }),
        row("keywords", "Keywords", "Phrase and exact", { also: "Broad, phrase or exact match; keyword ideas from your site and searches" }),
        row("negative_keywords", "Negative keywords", "A starter list", { also: "Per campaign, per ad group, or shared lists" }),
        row("rsa", "Responsive search ad", "Headlines and descriptions from your approved ads", { also: "Up to 15 headlines (30 characters) and 4 descriptions (90); 2 display paths; pin to a position", link: { label: "Ad creatives", href: "/dashboard/growth/campaigns/creatives" } }),
        row("final_url", "Final URL", "The landing page", { binds: "landingUrl" }),
      ],
    },
    {
      title: "Assets",
      rows: [
        row("sitelinks", "Sitelinks", "From your site", { also: "25-character text with two 35-character lines" }),
        row("callouts", "Callouts and snippets", "From your account", {}),
        row("images_logo", "Image, business name, logo", "From your brand kit", {}),
        row("other_assets", "Call, location, price, promotion, lead form", "Location from your Google listing", { also: "Others not used" }),
      ],
    },
    {
      title: "Shopping campaign",
      rows: [
        row("products", "Products", "Your Merchant Center feed", { also: "Inventory filter, product groups and their bids" }),
        row("priority_local", "Campaign priority and local inventory", "Medium, off", {}),
      ],
    },
    {
      title: "Other campaign types, not in this plan",
      rows: [
        row("pmax", "Performance Max", "Not used", { also: "Asset groups, product groups, audience signals, search themes, final URL expansion and exclusions, brand guidelines" }),
        row("demand_gen", "Demand Gen", "Not used", { also: "YouTube, Discover, Gmail and Display controls; look-alike segments; image, video, carousel and product ads" }),
        row("video_display_app", "Video, Display and App", "Not used", { also: "Video: reach, views, sequence. Display: responsive display ads. App: installs and engagement" }),
      ],
    },
  ],
};

const LINKEDIN: ChannelSettingsSpec = {
  key: "linkedin",
  label: "LinkedIn",
  logos: ["linkedin"],
  manager: "LinkedIn Campaign Manager",
  available: true,
  groups: [
    {
      title: "Campaign group",
      rows: [
        row("group", "Group", "A new group named after the plan", { also: "An existing group" }),
        row("group_budget", "Group budget and schedule", "None, the plan's dates", { binds: "dates", also: "Daily or total budget for the group, with group budget optimisation sharing it across campaigns" }),
        row("buying_type", "Buying type", "Auction", { also: "Reserved", flags: LOCK }),
      ],
    },
    {
      title: "Campaign",
      rows: [
        row("objective", "Objective", "Lead generation", { binds: "objective", also: "Brand awareness, engagement, video views, website visits, website conversions, job applicants", flags: LOCK }),
        row("ad_format", "Ad format", "Single image", { also: "Video, carousel, document, event, thought leader, message, conversation, text, follower and spotlight ads", flags: ["locked"] }),
        row("budget", "Budget", "Total", { binds: "budget", also: "Daily, total, or both", writable: true }),
        row("schedule", "Schedule and pacing", "The plan's dates, spread over the flight", { binds: "dates", also: "Pacing is set at create only; the start cannot move once it has started" }),
        row("bidding", "Bidding", "Maximum leads", { also: "Cost cap, target cost, manual bid (the bid and the goal change together)", flags: LEARN }),
        row("optimise_for", "Optimise for", "Leads", { also: "Qualified leads" }),
        row("ad_rotation", "Ad rotation", "Best-performing ads more often", { also: "Rotate evenly" }),
        notOffered("frequency_cap", "Frequency cap", "Not offered for Lead generation", "Brand awareness only: 3 to 30 impressions a week."),
        notOffered("audience_network", "LinkedIn Audience Network", "Off", "Not allowed with lead forms."),
        row("conversions", "Conversions counted", "Lead form submits", { also: "Add website conversions from the Insight tag", link: { label: "Tracking", href: "/dashboard/growth/campaigns/tracking" } }),
        row("political", "Political ad", "No", { also: "Required for campaigns that reach the EU" }),
      ],
    },
    {
      title: "Audience, include and exclude, with and/or",
      rows: [
        row("locations_language", "Locations and language", "The plan's places, English", { binds: "locations", also: "Where people live, or where they are recently; profile language" }),
        row("company", "Company", "From the plan's audience", { also: "Company names, industries, size, followers of your page, connections" }),
        row("job", "Job experience", "From the plan's audience", { also: "Job titles, functions, seniority, skills, years of experience" }),
        row("education_interests", "Education, interests, demographics", "Not used", { also: "Schools, degrees, fields of study; interests, groups; age, gender" }),
        row("matched", "Matched audiences", "From Audiences", { also: "Website visitors, contact lists, company lists; predictive audiences", link: { label: "Audiences", href: "/dashboard/growth/campaigns/audiences" } }),
        row("exclusions", "Exclusions and expansion", "Exclude current customers, audience expansion off", {}),
      ],
    },
    {
      title: "Ads, up to 15 per campaign",
      rows: [
        row("ad", "Ad", "From your approved ads", { also: "Intro text 600, headline 200, description 300 characters; or sponsor an existing post, or a thought leader post", link: { label: "Ad creatives", href: "/dashboard/growth/campaigns/creatives" } }),
        row("lead_form", "Lead form", "Your lead form", { also: "Fields, hidden fields, thank-you message and link" }),
        row("tracking_params", "Tracking parameters", "Campaign tags", { also: "Static or dynamic values" }),
      ],
    },
  ],
};

const X: ChannelSettingsSpec = {
  key: "x",
  label: "X",
  logos: ["x"],
  manager: "X Ads",
  available: true,
  groups: [
    {
      title: "Campaign",
      rows: [
        row("funding", "Funding source", "Your funding instrument on X", { flags: LOCK }),
        row("budget", "Budget and dates", "Daily and total budget, start and end", { binds: "budget", also: "Purchase order number optional" }),
      ],
    },
    {
      title: "Ad group",
      rows: [
        row("objective", "Objective", "Website traffic", { binds: "objective", also: "Reach, engagements, followers, video views, in-stream video views, app installs, app re-engagements; the same for every ad group in a campaign", flags: LOCK }),
        row("goal_pay", "Goal and pay by", "Site visits, impressions", { also: "Goals follow the objective; pay per impression or per click" }),
        row("bid", "Bid strategy", "Automatic", { also: "Maximum bid, or target bid" }),
        row("placements", "Placements", "All of X", { also: "Home timelines, Search, Profiles, Replies; X Audience Platform" }),
        row("frequency_expansion", "Frequency cap and expansion", "Not offered for traffic, expansion off", { also: "A cap comes with reach, engagement and video objectives (per 1, 7 or 30 days)" }),
        row("tag", "Website tag", "None installed", { also: "Without it, Peakhour cannot see sales from X ads", link: { label: "Tracking", href: "/dashboard/growth/campaigns/tracking" } }),
      ],
    },
    {
      title: "Targeting",
      rows: [
        row("who", "Locations, age, gender, languages", "From the plan", { binds: "locations" }),
        row("devices", "Devices", "All", { also: "Platforms, OS versions, carriers, Wi-Fi only, new devices" }),
        row("keywords", "Keywords", "From your products", { also: "Broad, phrase, exact or unordered; negative keywords" }),
        row("followers_interests", "Followers, interests, topics", "None", { also: "Follower look-alikes, interests, conversation topics, events, TV shows" }),
        row("custom_audiences", "Custom audiences", "From Audiences", { also: "Lists, site visitors, people who engaged with your posts or ads, and look-alikes", link: { label: "Audiences", href: "/dashboard/growth/campaigns/audiences" } }),
      ],
    },
    {
      title: "Ads",
      rows: [
        row("promoted_posts", "Promoted posts", "From your approved ads", { also: "An existing post or a new ad-only post (280 characters); image, video or carousel cards; a promoted post cannot be edited", link: { label: "Ad creatives", href: "/dashboard/growth/campaigns/creatives" } }),
        row("url_params", "URL parameters", "Campaign tags", {}),
      ],
    },
  ],
};

const TIKTOK: ChannelSettingsSpec = {
  key: "tiktok",
  label: "TikTok",
  logos: ["tiktok"],
  manager: "TikTok Ads Manager",
  available: false,
  groups: [
    {
      title: "Campaign",
      rows: [
        row("objective", "Objective", "Sales", { also: "Reach, traffic, video views, community interaction, app promotion, lead generation", flags: LOCK }),
        row("setup", "Setup", "Smart+", { also: "Manual; Smart+ can be fully automated, or keep budget, targeting and placements by hand" }),
        row("special_ab", "Special ad category and A/B test", "None, off", {}),
        row("budget", "Budget", "Campaign budget optimisation on, lifetime", { binds: "budget", also: "Daily or lifetime, at campaign or ad group level" }),
      ],
    },
    {
      title: "Ad group",
      rows: [
        row("optimisation_location", "Optimisation location and event", "Website, your pixel, Complete payment", { also: "App, instant page, messaging", flags: LOCK }),
        row("placements", "Placements", "Automatic", { also: "TikTok, Pangle, Global App Bundle" }),
        row("targeting", "Targeting", "Automatic, with the plan's places", { binds: "locations", also: "Custom: location, age, gender, language, spending power, household income; custom and look-alike audiences; interests and behaviours; devices; targeting expansion" }),
        row("optimise_billing", "Optimise for and billing", "Conversions, per 1,000 impressions", { also: "Clicks, value; billing per click, per 1,000 impressions or per view" }),
        row("bid", "Bid strategy", "Maximum delivery", { also: "Cost per result goal, cost cap, bid cap, highest value and minimum return", flags: CHECK }),
        row("schedule_delivery", "Schedule and delivery", "The plan's dates, all hours, standard", { binds: "dates", also: "Dayparting; standard or accelerated; a frequency cap with reach only", flags: CHECK }),
        row("attribution", "Attribution", "7-day click, 1-day view", { also: "Click 1, 7, 14 or 28 days; view off, 1 or 7 days", flags: CHECK }),
      ],
    },
    {
      title: "Ads",
      rows: [
        row("identity", "Identity", "Spark ad from your account", { also: "Your own posts or authorised creator posts; or a brand identity" }),
        row("format", "Format", "Single video", { also: "Carousel, catalog and video shopping ads, collection, instant page and lead form; images on Pangle", flags: CHECK }),
        row("text_button_link", "Text, button and link", "From your approved ads", { binds: "landingUrl", also: "Ad text 12 to 100 characters; standard or dynamic button; URL parameters and tracking URLs" }),
      ],
    },
  ],
};

export const CHANNEL_SETTINGS_SPEC: Record<SettingsChannelKey, ChannelSettingsSpec> = { meta: META, google: GOOGLE, linkedin: LINKEDIN, x: X, tiktok: TIKTOK };
export const SETTINGS_CHANNEL_ORDER: readonly SettingsChannelKey[] = ["meta", "google", "linkedin", "x", "tiktok"];

/** Every row of a channel, flattened. */
export function specRows(channel: SettingsChannelKey): SettingRow[] {
  return CHANNEL_SETTINGS_SPEC[channel].groups.flatMap((g) => g.rows);
}

/** Rows that offer a retired option (must be empty: rule E14). Exported for the test. */
export function retiredOptionsOffered(): Array<{ channel: SettingsChannelKey; row: string }> {
  const out: Array<{ channel: SettingsChannelKey; row: string }> = [];
  for (const { channel, label } of RETIRED_OPTIONS) {
    for (const r of specRows(channel)) {
      if (r.availability === "not_offered") continue;
      if (label.test(r.label) || (r.also && label.test(r.also) && !/no longer allows|retired/i.test(r.also))) out.push({ channel, row: r.key });
    }
  }
  return out;
}

/** The words for a flag, shown as a pill (words beside colour, rule E12). */
export const FLAG_WORDS: Record<SettingFlag, { tone: "lock" | "learn" | "high"; text: string; editText: string }> = {
  locked: { tone: "lock", text: "Locked after start", editText: "Locked" },
  learning: { tone: "learn", text: "Restarts learning", editText: "Restarts learning" },
  check: { tone: "high", text: "Check", editText: "Check" },
};

/** The way out for a setting the channel locks once it runs. */
export function lockedWayOut(): string {
  return "The channel does not allow changing it once the campaign runs. Start a new campaign to use another one.";
}

/** The channel a plan app key belongs to. Instagram and Facebook are one Meta campaign; Google Search and Shopping are Google. */
export function settingsChannelForApp(appKey: string): SettingsChannelKey | null {
  switch (appKey) {
    case "instagram":
    case "facebook":
    case "messenger":
    case "threads":
    case "whatsapp_status":
      return "meta";
    case "google_search":
    case "google_shopping":
    case "youtube":
      return "google";
    case "linkedin":
      return "linkedin";
    case "x":
      return "x";
    case "tiktok":
      return "tiktok";
    default:
      return null;
  }
}
