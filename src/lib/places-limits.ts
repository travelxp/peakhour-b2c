/**
 * What a channel cannot do with a place, so the Locations editor does not offer it (the api refuses it at Start: GOOGLE_PART_PLACES, LINKEDIN_NO_RADIUS). Google's Shopping and
 * YouTube parts show in whole places, so with either on the one Locations row takes no radius, no dropped pin and no place left out; Search alone takes all three. LinkedIn
 * targets whole places only.
 */

import type { CampaignPlan } from "@/lib/api/campaign-plan";
import type { PlacesLimits } from "@/components/growth-campaign/setting-editors/types";
import type { SettingsChannelKey } from "@/lib/channel-settings-spec";

export function placesLimits(plan: Pick<CampaignPlan, "apps">, channel: SettingsChannelKey): PlacesLimits | undefined {
  if (channel === "linkedin") return { noRadius: "LinkedIn targets whole places, so a radius or a dropped pin is not offered." };
  if (channel === "google") {
    const parts = [plan.apps.google_shopping?.on ? "Shopping" : "", plan.apps.youtube?.on ? "YouTube" : ""].filter(Boolean);
    if (parts.length === 0) return undefined;
    const why = `Radius and leaving places out work for Search only. ${parts.join(" and ")} ${parts.length > 1 ? "show" : "shows"} in whole places: turn ${parts.length > 1 ? "them" : "it"} off to use them.`;
    return { noRadius: why, noExclude: true };
  }
  return undefined;
}
