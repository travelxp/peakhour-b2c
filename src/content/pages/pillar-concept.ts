import type { PillarConcept, PillarJob, PillarStatus } from "@/components/concept/pillar-keys";
import { capabilityStatus } from "@/lib/seo/status";
import type { Surface } from "@/lib/seo/types";

/*
 * The five pillar pages (/commerce /content /growth /support /presence) in the concept artifact's words (owner 2026-12-15:
 * the artifact wins on copy). One shape, five records, one component set (components/concept/pillar-page.tsx). What each
 * page is allowed to say stays in the HubContent beside it (commerce.ts ...), built from approved claims; the status of every
 * job and of the page itself is READ from the capability records here, so a record that moves updates the chip and a record
 * that is not live can never read as live.
 *
 * Where the artifact says more than the records allow, the sentence below is the narrower one (see the PR for each case):
 * Support's replies are not live (the records say development); Search Console is not live; Instagram is live and TikTok has no
 * record; LinkedIn Ads is not live; "prices that don't match Google" is not something the catalogue check does.
 */

/** A job's status as the page shows it: live (no chip), beta, or soon (every other state). */
function status(capabilityId: string, surface: Surface): PillarStatus {
  const s = capabilityStatus(capabilityId, surface);
  return s === "live" || s === "beta" ? s : "soon";
}

const job = (
  capabilityId: string,
  surface: Surface,
  title: string,
  headline: string,
  body: string,
  mock: PillarJob["mock"],
): PillarJob => ({ title, headline, body, mock, status: status(capabilityId, surface) });

export const COMMERCE_CONCEPT: PillarConcept = {
  key: "commerce",
  kicker: "Peakhour Commerce",
  h1: ["The salesperson", "who never clocks out."],
  lede: "Answers shoppers, suggests what goes with it and keeps your catalogue shop-ready. All day, all night, from your real stock.",
  status: "live",
  pains: [
    "“Someone asked about sizes at 2 am. I saw it at 10.”",
    "“I know the bag goes with the shirt. My store doesn’t.”",
    "“Half my listings still have one photo.”",
  ],
  jobs: [
    job(
      "commerce.ai_shopping_assistant",
      "shopify",
      "Shopping assistant",
      "Answers in seconds, from your real catalogue.",
      "Sizes, stock, delivery times and fabric questions, answered in the shopper’s language. It answers from your catalogue and your policies.",
      "chat",
    ),
    job(
      "commerce.product_recommendations",
      "shopify",
      "Smart Rails",
      "Suggestions that say why.",
      "“Complete the look” rails built from what people actually buy together. You approve each rail before it goes live.",
      "rails",
    ),
    job(
      "content.seo_audit",
      "shopify",
      "Catalogue checks",
      "Finds what’s costing you sales.",
      "Thin descriptions, missing photos and gaps in prices or product details. Every fix is drafted for your yes.",
      "catalogue",
    ),
  ],
  steps: [
    { title: "Connect Shopify", body: "Peakhour reads your products, stock and orders." },
    { title: "Set the rules", body: "Tone, policies and what it should never promise." },
    { title: "Approve the first fixes", body: "Then it keeps working from your approvals." },
  ],
  team: [
    { key: "content", note: "Shares your catalogue with Content, so posts are about real products." },
    { key: "growth", note: "Sends you a WhatsApp when a selling product is about to run out." },
    { key: "support", note: "Will share orders and stock, so answers come from real data." },
    { key: "presence", note: "Keeps product details the same everywhere." },
  ],
  connects: [
    { key: "shopify", name: "Shopify", logo: "shopify", record: "live" },
    { key: "whatsapp", name: "WhatsApp Business", logo: "whatsapp", record: "live" },
  ],
  faqs: [
    { q: "Does it work with my Shopify theme?", a: "Yes, any current Shopify theme (one that supports app blocks). No code needed." },
    { q: "Will it change my products without asking?", a: "No. Every listing change waits for your approval." },
    { q: "Which languages can shoppers use?", a: "Their own, including Hindi. They get answers in the same language." },
  ],
};

export const CONTENT_CONCEPT: PillarConcept = {
  key: "content",
  kicker: "Peakhour Content",
  h1: ["The creative team", "that never runs out of ideas."],
  lede: "Plans, writes and publishes posts, blogs and newsletters in your voice, about what’s actually selling.",
  status: "live",
  pains: ["“I should post something. Anything.”", "“Everything I write sounds like an ad.”", "“I posted. Did it sell? No idea.”"],
  jobs: [
    job(
      "content.brand_voice",
      "web",
      "Your voice, learned",
      "Sounds like you. Not like a robot.",
      "Reads how you write and keeps it. Every edit you make teaches it a little more.",
      "voice",
    ),
    job(
      "content.social_publishing",
      "web",
      "A week planned for you",
      "Ideas from what sells and what people ask.",
      "Bestsellers, new arrivals and the questions shoppers keep asking become a week of posts. You move things around, it fills the gaps.",
      "week",
    ),
    job(
      "content.social_publishing",
      "web",
      "One idea, every format",
      "A post, a carousel and a newsletter. One brief.",
      "Turns one idea into the right shape for every channel, then publishes on schedule once you say yes.",
      "fan",
    ),
  ],
  steps: [
    { title: "Share a few past posts", body: "So it learns how you sound." },
    { title: "Connect your channels", body: "Facebook Pages, Instagram, LinkedIn, X and Beehiiv. WordPress, YouTube and Threads soon." },
    { title: "Approve the week", body: "Edit anything. It learns from every change." },
  ],
  team: [
    { key: "commerce", note: "Knows your catalogue for every post." },
    { key: "support", note: "Turns the most-asked questions into posts." },
    { key: "growth", note: "Lets you boost a published LinkedIn post into an ad." },
    { key: "presence", note: "Keeps your Google posts fresh too." },
  ],
  connects: [
    { key: "facebook_pages", name: "Facebook Pages", logo: "facebook", record: "live" },
    { key: "instagram", name: "Instagram", logo: "instagram", record: "live" },
    { key: "linkedin_content", name: "LinkedIn", logo: "linkedin", record: "live" },
    { key: "x", name: "X", logo: "x", record: "live" },
    { key: "beehiiv", name: "Beehiiv", logo: "beehiiv", record: "live" },
    { key: "tiktok", name: "TikTok", logo: "tiktok", record: "catalog" },
    { name: "WordPress", logo: "wordpress", record: "soon" },
    { name: "YouTube", logo: "youtube", record: "soon" },
    { name: "Threads", logo: "threads", record: "soon" },
  ],
  faqs: [
    { q: "Does anything post without me?", a: "Only if you set it to. By default every post waits for your approval." },
    { q: "Can I edit the drafts?", a: "Always. Every edit teaches it your style." },
    {
      q: "Is Instagram supported?",
      a: "Yes, for images and carousels of 2 to 10 images, through your Meta connection. WordPress, YouTube and Threads are coming soon.",
    },
  ],
};

export const GROWTH_CONCEPT: PillarConcept = {
  key: "growth",
  kicker: "Peakhour Growth",
  h1: ["The marketer", "who looks beyond the numbers."],
  lede: "Drafts a growth strategy and a channel recommendation from your goal and budget, shows how your campaigns are doing, and waits for your approval before anything changes.",
  status: "live",
  pains: ["“Is that campaign even working?”", "“I boosted a post and hoped for the best.”", "“The agency report is 14 pages. I read one.”"],
  jobs: [
    job(
      "growth.campaign_planning",
      "web",
      "Plans from your goal",
      "Tell it what you want. It drafts the how.",
      "Pick a goal and a budget. It drafts a first growth strategy and a channel recommendation, for you to approve.",
      "plan",
    ),
    job(
      "growth.meta_ads",
      "web",
      "Your campaigns, in plain words",
      "See what’s working.",
      "Lists your Meta campaigns, ad sets and ads with their results, and lets you pause or resume them.",
      "daily",
    ),
    job(
      "commerce.manage_store_from_whatsapp",
      "whatsapp",
      "Your money, your CONFIRM",
      "Nothing spends without you.",
      "Any change that spends money waits for you to reply CONFIRM on WhatsApp. Ignore it and nothing happens.",
      "confirm",
    ),
  ],
  steps: [
    { title: "Connect your ad accounts", body: "Meta and X today. LinkedIn Ads and Google Ads soon." },
    { title: "Set a goal and budget", body: "More sales, new customers or win-backs." },
    { title: "Approve, then CONFIRM", body: "Plans need your yes. Spending needs your CONFIRM." },
  ],
  team: [
    { key: "commerce", note: "Knows your catalogue and stock." },
    { key: "content", note: "Lets you boost a published LinkedIn post into an ad." },
    { key: "support", note: "Shows what shoppers ask your assistant before they buy." },
    { key: "presence", note: "Search tracking for Google is coming soon." },
  ],
  connects: [
    { key: "meta_ads", name: "Meta Ads", logo: "meta", record: "live" },
    { key: "x_ads", name: "X Ads", logo: "x", record: "live" },
    { key: "linkedin_ads", name: "LinkedIn Ads", logo: "linkedin", record: "soon" },
    { key: "google_ads", name: "Google Ads", logo: "google-ads", record: "soon" },
    { name: "TikTok Ads", logo: "tiktok", record: "soon" },
  ],
  faqs: [
    { q: "Will it spend money on its own?", a: "Never. Anything that spends waits for your CONFIRM on WhatsApp." },
    {
      q: "Which ad platforms work?",
      a: "Meta Ads and X Ads today. LinkedIn Ads, Google Ads and TikTok Ads are coming soon.",
    },
    { q: "Do I need an agency?", a: "No. Growth drafts the plan, checks your campaigns and explains each change, and you decide." },
  ],
};

export const SUPPORT_CONCEPT: PillarConcept = {
  key: "support",
  kicker: "Peakhour Support",
  h1: ["Answers every customer,", "in seconds."],
  lede: "Coming soon: answers shoppers on WhatsApp and site chat in seconds and hands you only what needs you. Confirming COD orders on WhatsApp works today.",
  status: status("support.whatsapp_support", "whatsapp"),
  statusNote:
    "Coming soon: answering shoppers on WhatsApp and handing you the ones that need a person. Live today: cash-on-delivery confirmations on WhatsApp, and a list of what shoppers asked your assistant that it could not answer.",
  pains: ["“Same question, fortieth time today.”", "“WhatsApp says 200 unread.”", "“COD orders keep coming back.”"],
  jobs: [
    job(
      "support.whatsapp_support",
      "whatsapp",
      "Replies in seconds",
      "Every chat answered, day or night, once it opens.",
      "Product, order and delivery questions answered on WhatsApp and site chat, from your real orders and policies.",
      "convo",
    ),
    job(
      "support.whatsapp_support",
      "whatsapp",
      "In their language",
      "Hindi in, Hindi out.",
      "Shoppers ask in their own language, including Hindi, and get the answer in the same one.",
      "hindi",
    ),
    job(
      "commerce.cod_confirmation",
      "shopify",
      "COD confirmations",
      "Fewer orders coming back.",
      "Every cash-on-delivery order is confirmed on WhatsApp before it ships, so you only ship what people want.",
      "cod",
    ),
  ],
  steps: [
    { title: "Connect WhatsApp and your store", body: "Your business number, your orders. COD confirmation works today." },
    { title: "Teach it your policies", body: "Returns, delivery, sizing. In plain words, once replies open." },
    { title: "Choose what needs you", body: "Everything else will get answered." },
  ],
  team: [
    { key: "commerce", note: "Will answer from your live catalogue and orders." },
    { key: "content", note: "Shows what shoppers asked that your assistant could not answer." },
    { key: "growth", note: "Shows the questions shoppers ask before they buy." },
    { key: "presence", note: "Answers will line up with your Google profile." },
  ],
  connects: [
    { key: "whatsapp", name: "WhatsApp Business", logo: "whatsapp", record: "live" },
    { key: "shopify", name: "Shopify", logo: "shopify", record: "live" },
  ],
  faqs: [
    {
      q: "Can I see what it couldn’t answer?",
      a: "Yes. Every unanswered question is listed so you can teach it. A shared inbox is coming soon.",
    },
    { q: "Does it replace me?", a: "No. When replies open, it will answer the repeat questions and hand you the ones that need a person." },
    {
      q: "Which channels does it cover?",
      a: "WhatsApp and your website chat. The WhatsApp support assistant is coming soon; shoppers can already ask your shopping assistant on your site and on WhatsApp.",
    },
  ],
};

export const PRESENCE_CONCEPT: PillarConcept = {
  key: "presence",
  kicker: "Peakhour Presence",
  h1: ["The one who makes sure", "you’re seen."],
  lede: "Keeps your Google profile right and drafts a reply to every review. Search tracking is coming soon. In beta.",
  status: status("presence.gbp_management", "web"),
  statusNote:
    "Changes reach Google only once Peakhour switches sending on for Google, and each one waits for an admin on your team to approve it.",
  pains: [
    "“Did I update the Diwali hours on Google?”",
    "“That one-star review is still sitting there.”",
    "“I don’t know what people search to find me.”",
  ],
  jobs: [
    job(
      "presence.gbp_management",
      "web",
      "Profile kept right",
      "Hours, photos and posts, always current.",
      "Holiday hours, new photos and fresh posts, prepared for your yes so your profile never goes stale.",
      "gbp",
    ),
    job(
      "presence.review_management",
      "web",
      "A reply for every review",
      "Thoughtful, in your voice.",
      "Every review gets a drafted reply, including the hard ones. You read it, tweak it, approve it.",
      "reviews",
    ),
    job(
      "integration.google_search_console",
      "web",
      "Search watch",
      "See how people find you.",
      "Shows which searches find you, where you’re climbing and where you’re slipping.",
      "search",
    ),
  ],
  steps: [
    { title: "Connect Google", body: "Your Business Profile today. Search Console soon." },
    { title: "Review the first fixes", body: "Hours, photos and any reviews waiting." },
    { title: "See your listing score", body: "The next fixes, in order, and an email when something changes." },
  ],
  team: [
    { key: "commerce", note: "Product and store details come from Commerce." },
    { key: "content", note: "Lets you prepare Google posts for your approval." },
    { key: "support", note: "Answers will line up with your Google profile." },
    { key: "growth", note: "Search tracking is coming soon." },
  ],
  connects: [
    { key: "google_business_profile", name: "Google Business Profile", logo: "gbp", record: "beta" },
    { name: "Google Search Console", logo: "search-console", record: "soon" },
  ],
  faqs: [
    {
      q: "Is Presence ready?",
      a: "Presence is in beta. Profile edits and review replies are prepared for your approval.",
    },
    { q: "Will it reply to reviews on its own?", a: "No. Every reply waits for your yes." },
    { q: "Do I need a website?", a: "No. A Google Business Profile is enough to start." },
  ],
};

export const PILLAR_CONCEPTS: Record<PillarConcept["key"], PillarConcept> = {
  commerce: COMMERCE_CONCEPT,
  content: CONTENT_CONCEPT,
  growth: GROWTH_CONCEPT,
  support: SUPPORT_CONCEPT,
  presence: PRESENCE_CONCEPT,
};
