/**
 * The /help page, in the concept artifact's words (owner 2026-12-15: the artifact wins on copy), with the lines the
 * product does not back left out or reworded (see docs/concept-rollout.md). Plain data, so the server page and the
 * client search share it without a client reference (a value exported from a "use client" module becomes one).
 *
 * The trial and Peaks sentences come from the catalog and arrive as arguments; with none given the topic says nothing
 * about a trial or a number (fail closed, as lib/trial-copy does).
 */
export type HelpTopic = {
  id: string;
  /** A file under /concept/img. */
  icon: "e-app" | "e-commerce" | "e-support" | "e-content" | "e-growth" | "e-presence";
  title: string;
  body: string;
  link?: { lead: string; href: string; label: string };
};

export const HELP_PLACEHOLDER = "Search: COD, Peaks, approvals, WhatsApp…";

export function helpTopics({ trialSentence, peaksIncluded }: { trialSentence: string | null; peaksIncluded: string | null }): HelpTopic[] {
  return [
    {
      id: "getting-started",
      icon: "e-app",
      title: "Getting started",
      body: `Sign up with your email and store, connect your channels, then choose what needs your approval.${trialSentence ? ` ${trialSentence}` : ""}`,
    },
    {
      id: "shop-assistant",
      icon: "e-commerce",
      title: "Setting up the shop assistant",
      body: "Install the Shopify app. The assistant learns from your catalogue and policies.",
    },
    {
      id: "cod",
      icon: "e-support",
      title: "How COD confirmations work",
      body: "When a cash-on-delivery order arrives on Shopify, Peakhour asks the shopper on WhatsApp to confirm or cancel.",
    },
    {
      id: "voice",
      icon: "e-content",
      title: "Teaching Peakhour your voice",
      body: "Share a few past posts. Every edit you make to a draft teaches it more.",
    },
    {
      id: "approvals",
      icon: "e-growth",
      title: "Approvals and CONFIRM",
      body: "Anything that spends money waits for your CONFIRM.",
    },
    {
      id: "google",
      icon: "e-presence",
      title: "Connecting Google",
      body: "Connect Google Business Profile and Search Console from Settings. Presence is in beta.",
    },
    {
      id: "peaks",
      icon: "e-app",
      title: "Peaks and billing",
      body: `${peaksIncluded ? `Peakhour Suite includes ${peaksIncluded} a month. ` : "Peakhour Suite includes a monthly amount of Peaks. "}Peaks are used only when Peakhour does work.`,
    },
    {
      id: "deleting",
      icon: "e-app",
      title: "Deleting your data",
      body: "",
      link: { lead: "See", href: "/data-deletion", label: "Delete your data" },
    },
  ];
}
