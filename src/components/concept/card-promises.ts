import { evidenceOf } from "@/content/pages/shared";
import type { PillarSlug } from "@/lib/pillars";

/**
 * What each module line of the one-price card says, in the artifact's words. The beta and coming-soon notes come from the
 * capability records (evidenceOf), never typed here, so a module that ships drops its note by itself.
 */
export function cardPromises(): Partial<Record<PillarSlug, string>> {
  const note = (id: string, what: string) => {
    const s = evidenceOf(id).status;
    return s === "live" ? "" : s === "beta" ? ` ${what} in beta.` : ` ${what} coming soon.`;
  };
  const presence = evidenceOf("presence.gbp_management").status;
  return {
    presence: `Google profile edits and review replies, approved by you.${presence === "live" ? "" : presence === "beta" ? " In beta." : " Coming soon."}`,
    commerce: "A shop assistant that answers buyers from your real catalogue, 24/7.",
    content: "Social, blog and newsletters, drafted in your voice, on schedule.",
    support: `See what shoppers asked that the assistant couldn’t answer.${note("support.channel_inbox", "Shared inbox")}`,
    growth: `Campaign drafts, Meta and X ads and LinkedIn posts, with your approval.${note("growth.google_ads", "Google Ads")}`,
  };
}
