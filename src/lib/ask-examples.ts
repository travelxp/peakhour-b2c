/**
 * Ask Peakhour: example questions and "what Ask can read", per Console area (Phase 4, K9). Pages hand their questions to the empty state;
 * the area comes from the same route key the api selects engines on. Pure, so every area is covered by a test.
 */

export const ASK_AREAS = ["home", "inbox", "leads", "content", "studio", "growth", "commerce", "presence", "website", "peaks", "settings"] as const;
export type AskArea = (typeof ASK_AREAS)[number];

const AREA_OF_ROOT: Record<string, AskArea> = {
  dashboard: "home",
  overview: "home",
  inbox: "inbox",
  leads: "leads",
  content: "content",
  calendar: "content",
  studio: "studio",
  growth: "growth",
  ads: "growth",
  commerce: "commerce",
  presence: "presence",
  website: "website",
  insights: "website",
  peaks: "peaks",
  settings: "settings",
  integrations: "settings",
  account: "settings",
};

/** The area a route key (`content.results`, `presence.reviews`, `dashboard`) belongs to; home for anything unknown. */
export function askAreaOf(routeKey: string | null | undefined): AskArea {
  const root = (routeKey ?? "dashboard").split(".")[0] ?? "dashboard";
  return AREA_OF_ROOT[root] ?? "home";
}

export const AREA_NAMES: Record<AskArea, string> = {
  home: "Home",
  inbox: "Inbox",
  leads: "Leads",
  content: "Content",
  studio: "Studio",
  growth: "Growth",
  commerce: "Commerce",
  presence: "Presence",
  website: "Website",
  peaks: "Peaks",
  settings: "Settings",
};

export const AREA_EXAMPLES: Record<AskArea, string[]> = {
  home: ["What needs my attention today?", "How did the business do this week compared with last week?", "Which of my stores sold most this month?"],
  inbox: ["Which customer questions come up most?", "How many conversations are waiting for a reply?", "What did customers complain about this month?"],
  leads: ["Which leads should I follow up first?", "Which companies are paying attention to us?", "How many new leads came in this month?"],
  content: ["Which post earned the most this month?", "Which LinkedIn post should I boost?", "Why did Instagram views fall?"],
  studio: ["What did I make in Studio this week?", "Which creative style performed best?", "How many Peaks did Studio use this month?"],
  growth: ["How are my campaigns doing?", "Which campaign should I pause?", "How much did I spend on ads this week?"],
  commerce: ["Which products sold the most this month?", "What stock should I reorder before Christmas?", "How are my product reviews doing?"],
  presence: ["Close Monday for Diwali", "Bandra shop kal 10 baje khulega", "How are my reviews doing?"],
  website: ["How's my website traffic and search doing?", "What should I do to get more search traffic?", "Which pages get the most visitors?"],
  peaks: ["How many Peaks did I use this month, and on what?", "When will my Peaks run out?", "Which actions cost the most?"],
  settings: ["Which channels are connected?", "Who has access to this business?", "What is not connected yet?"],
};

/** What Ask reads in each area, for the empty state. Plain words; it is the same list the api's helpers cover. */
export const AREA_READS: Record<AskArea, string> = {
  home: "your whole business: sales, leads, content and what needs attention",
  inbox: "your conversations, what customers ask about and support results",
  leads: "your leads and the companies paying attention to you",
  content: "your posts, schedule and results across channels",
  studio: "what you made in Studio and how it performed",
  growth: "your campaigns, spend, goals and the decisions waiting for you",
  commerce: "your products, stock, pricing, reviews and orders",
  presence: "your listings, reviews and how customers found you",
  website: "your website traffic, search performance and top pages",
  peaks: "your Peaks balance and what used them (owners and admins)",
  settings: "your connected channels and team (some areas need an owner or admin)",
};

export function examplesFor(routeKey: string | null | undefined): string[] {
  return AREA_EXAMPLES[askAreaOf(routeKey)];
}
