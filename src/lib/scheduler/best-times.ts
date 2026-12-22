/**
 * The business's own best time to post, per channel (Content Wave 3, W3-C). Backed by GET /v1/content/best-times: the api works the time out of the business's own published
 * posts (a day and an hour in its own time zone, shown only when it has repeat history) and says whether a channel's figure is the business's own or the channel's typical one.
 * The words are made here, from that answer, so the composer and the calendar say the same thing.
 */
import { api } from "../api";
import { channelDisplayName } from "./format";
import { slotInZone, timeOfDayInZone } from "../zoned-time";
import { zoneLabel } from "../team-time-zone";

export interface BestTimeView {
  channel: string;
  /** `own`: from this business's posts. `typical`: not enough history yet. */
  source: "own" | "typical";
  timezone: string;
  /** "Tue 7 pm" for own, "8 am" for typical; null when the channel has neither. */
  label: string | null;
  /** How many of the business's own posts the figure comes from (all the posts that have results; NOT the slot's). */
  scoredPosts: number;
  /** How many posts the CHOSEN slot rests on ("from 2 posts at this time"). Absent on an older api, which then says the total. */
  bestPosts?: number;
  /** The own best slot (0 = Sunday) on `timezone`'s clock; null for a typical figure. The api sends it; it lets the page show the time on the team's clock. */
  best?: { dayOfWeek: number; hour: number; posts?: number } | null;
  /** The channel's typical times of day on `timezone`'s clock, in the api's order. */
  typical?: Array<{ hour: number; minute: number }>;
}

export interface BestTimesResponse {
  channels: BestTimeView[];
}

export const bestTimes = {
  get(channels: readonly string[]) {
    const query = channels.length > 0 ? `?channels=${encodeURIComponent(channels.join(","))}` : "";
    return api.get<BestTimesResponse>(`/v1/content/best-times${query}`);
  },
};

/**
 * "Your best time on LinkedIn: Tue 7 pm (from your last 31 posts)", or "Typical best time on LinkedIn: 8 am" while the business has no repeat history of its own.
 * Null when there is nothing to say (a channel that keeps no best time). PURE.
 */
export function bestTimeLine(view: BestTimeView | undefined, shownZone?: string, now: Date = new Date(), nameZone = false): string | null {
  if (!view || !view.label) return null;
  // The api works the time out on the business's clock. It is shown on the TEAM's clock (`shownZone`), converted here, so the line never names a zone or reads in the wrong one.
  let label = view.label;
  let clock = "";
  if (shownZone && view.timezone && view.timezone !== shownZone) {
    if (view.source === "own" && view.best) label = slotInZone(view.best, view.timezone, shownZone, now);
    else if (view.source === "typical" && view.typical?.[0]) label = timeOfDayInZone(view.typical[0], view.timezone, shownZone, now);
    // an answer without the numbers cannot be converted: say whose clock it is rather than let it be read on the wrong one
    else clock = `, ${view.timezone.replace(/_/g, " ")} time`;
  }
  // Create says whose clock it is in a few words ("India time") so nobody has to convert
  if (nameZone && shownZone && !clock) label = `${label} ${zoneLabel(shownZone)}`;
  const name = channelDisplayName(view.channel);
  if (view.source === "own") {
    // ★THE SLOT'S OWN EVIDENCE (TZONE, A2-18): "from your last 50 posts" overclaimed when the winning slot rested on 2 of them
    if (Number.isInteger(view.bestPosts) && (view.bestPosts as number) >= 1) {
      const n = view.bestPosts as number;
      return `Your best time on ${name}: ${label} (from ${n === 1 ? "1 post" : `${n} posts`} at this time${clock})`;
    }
    if (!Number.isInteger(view.scoredPosts) || view.scoredPosts < 1) return `Your best time on ${name}: ${label}${clock}`;
    const posts = view.scoredPosts === 1 ? "your last post" : `your last ${view.scoredPosts} posts`;
    return `Your best time on ${name}: ${label} (from ${posts}${clock})`;
  }
  return `Typical best time on ${name}: ${label}${clock}`;
}
