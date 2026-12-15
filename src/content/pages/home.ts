import type { BaseContent, HubItem } from "@/components/marketing/seo/content-types";
import { pathFor } from "@/lib/seo/resolve";
import { liveItem, soonItem } from "./hub-helpers";

/** The home page: what Peakhour does, one card per part, with the status each record gives it. Cards are built from approved claims. */
export type HomeModule = HubItem & { href: string };

export const HOME_MODULES: HomeModule[] = [
  { ...liveItem("commerce.ai_shopping_assistant.answers_from_catalogue", "shopify", "Commerce"), href: pathFor("commerce") },
  { ...liveItem("content.brand_voice.learns_your_voice", "web", "Content"), href: pathFor("content") },
  { ...liveItem("growth.campaign_planning.plan_for_approval", "web", "Growth"), href: pathFor("growth") },
  {
    ...soonItem(
      "support.channel_inbox",
      "web",
      "Support",
      "Coming soon: answering shoppers on WhatsApp and handing the hard ones to your team. Today it shows what shoppers asked your assistant that it could not answer.",
    ),
    href: pathFor("support"),
  },
  { ...liveItem("presence.gbp_management.prepare_and_approve", "web", "Presence"), href: pathFor("presence") },
];

/**
 * The home FAQ, in the concept artifact's words (the artifact wins on copy, owner 2026-12-15). Two answers name Support
 * on WhatsApp and Google presence, which the capability records do not yet mark live, so each carries its status.
 * The trial and Peaks answers come from the catalog and are added by the page, in the artifact's order.
 */
export const HOME_FAQ = {
  what: {
    q: "What is Peakhour?",
    a: "A team of five specialists, Commerce, Content, Growth, Support and Presence, that runs the daily work of your business. You approve what goes out.",
  },
  who: {
    q: "Which businesses does it work for?",
    a: "Online brands on Shopify get every feature that is live. Any business can use Content, Growth and Google presence (in beta). The shared inbox and AI replies in Support are coming soon.",
  },
  shopify: { q: "Do I need Shopify?", a: "No. Shopify unlocks the store features. Everything else works without it." },
  goesOut: {
    q: "Does anything go out without me?",
    a: "Only what you set to automatic, like order messages. Anything that spends money always waits for your CONFIRM.",
  },
  notLive: {
    q: "What is not live yet?",
    a: "Coming soon: the shared inbox and AI replies in Support, Google Ads, LinkedIn Ads, WordPress and WooCommerce. Peakhour Summit and Google Business Profile support are in beta.",
  },
} as const;

/** Everything on the home page except the closing sentence, which depends on the live signup mode. */
export function homeContent(closingBody: string): BaseContent {
  return {
    crumbs: [],
    eyebrow: "The AI business platform for growing brands",
    directAnswer:
      "Peakhour runs your sales, content, marketing, customer support and online presence, together. You approve what goes out.",
    secondaryCta: { label: "See how Peakhour works", href: pathFor("how.it.works") },
    faqs: [HOME_FAQ.what, HOME_FAQ.who, HOME_FAQ.shopify, HOME_FAQ.goesOut, HOME_FAQ.notLive],
    related: [
      { label: "How Peakhour works", href: pathFor("how.it.works"), note: "Connect, approve, then let it run." },
      { label: "Peakhour for Shopify", href: pathFor("shopify"), note: "Every Shopify feature, install and billing." },
      { label: "Peakhour pricing", href: pathFor("pricing"), note: "One plan for everything Peakhour does, with Peaks included." },
      { label: "Commerce", href: pathFor("commerce"), note: "The shopping assistant for Shopify and WhatsApp." },
      { label: "Growth", href: pathFor("growth"), note: "Plans, ads and Peakhour Summit, in beta." },
      { label: "Peaks", href: pathFor("peaks"), note: "Peaks pay for the AI work." },
    ],
    closing: { headline: "Stop being the glue between every part of your business.", body: closingBody },
  };
}
