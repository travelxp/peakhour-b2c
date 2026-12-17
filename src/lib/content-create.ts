import { metaPostProblems, buildMetaChannel, metaPostTitle, isMetaComposeChannel } from "@/lib/meta-compose";
import { PLATFORM_LIMITS } from "@/components/composer/types";
import { buildScheduleChannels } from "@/lib/linkedin-composer";
import type { PlatformRecommendation } from "@/lib/api/repurpose";
import { isComposeChannel, type ComposeChannel } from "@/lib/compose-channel";
import type { CommitPlanRequest } from "@/lib/scheduler/types";

/**
 * The pure half of Content > Create, the one composer (Console redesign, MAP content-create). No React, so the rules are tested.
 *
 * Channel fit only PRE-TICKS channels. The merchant's own tick always wins, in both directions: a channel they ticked stays ticked
 * when the fit says skip, and one they unticked stays off when the fit says go.
 */

export const CREATE_CHANNELS: readonly ComposeChannel[] = ["linkedin", "instagram", "facebook", "x", "threads"];

export interface MediaItem {
  url: string;
  mime: string;
}

/** What the fit says about one channel, in words a merchant reads. */
export interface FitRow {
  channel: ComposeChannel;
  /** "Strong fit", "Good fit", "Skip", or "No read yet" when the recommender gave nothing. */
  word: string;
  band: "green" | "amber" | "grey" | "none";
  rationale?: string;
  /** Pre-ticked by the fit. */
  recommended: boolean;
}

/** Turn the recommender's rows into one FitRow per connected channel. A channel the recommender did not rate is "No read yet" and not pre-ticked. */
export function fitRows(connected: readonly ComposeChannel[], recs: readonly PlatformRecommendation[] | undefined): FitRow[] {
  return connected.map((channel) => {
    const rec = recs?.find((r) => r.channel === channel);
    if (!rec) return { channel, word: "No read yet", band: "none", recommended: false };
    const blocked = !!rec.hardBlocks?.length;
    const band = blocked ? "grey" : rec.band;
    return {
      channel,
      band,
      word: band === "green" ? "Strong fit" : band === "amber" ? "Good fit" : "Skip",
      rationale: rec.rationale,
      recommended: band !== "grey",
    };
  });
}

/** The choices a link starts with: `?channel=<key>` (a channel page's New post or Reuse) ticks that channel. A key that is not a channel we post to ticks nothing. */
export function seedChoices(channel: string | null | undefined): Record<string, boolean> {
  return typeof channel === "string" && isComposeChannel(channel) ? { [channel]: true } : {};
}

/** The ticked channels: the merchant's choice where they made one, else the fit's pre-tick. */
export function tickedChannels(rows: readonly FitRow[], choices: Readonly<Record<string, boolean>>): ComposeChannel[] {
  return rows.filter((r) => (r.channel in choices ? choices[r.channel] : r.recommended)).map((r) => r.channel);
}

/** What stops this text going to this channel, in plain words. Empty means it can go. */
export function channelProblems(channel: ComposeChannel, text: string, media: readonly MediaItem[]): string[] {
  if (isMetaComposeChannel(channel)) return metaPostProblems(channel, { text, media, link: "" });
  const t = text.trim();
  const limit = PLATFORM_LIMITS[channel];
  const out: string[] = [];
  if (!t) out.push("Write something to post.");
  if (t.length > limit.maxChars) out.push(`${limit.label} allows ${limit.maxChars.toLocaleString("en-US")} characters. This is ${t.length.toLocaleString("en-US")}.`);
  return out;
}

export interface LinkedInAuthorChoice {
  authorKey: string;
  personUrn: string;
}

/** The scheduler's channel entries for the ticked channels. LinkedIn needs its author, so it is left out until one is picked. */
export function buildChannels(
  ticked: readonly ComposeChannel[],
  text: string,
  media: readonly MediaItem[],
  linkedin: LinkedInAuthorChoice | null,
): CommitPlanRequest["channels"] {
  const out: CommitPlanRequest["channels"] = [];
  const urls = media.map((m) => m.url);
  for (const channel of ticked) {
    if (isMetaComposeChannel(channel)) {
      out.push(buildMetaChannel(channel, { text, media, link: "" }));
    } else if (channel === "linkedin") {
      if (!linkedin) continue;
      out.push(
        ...buildScheduleChannels({
          authorKey: linkedin.authorKey,
          personUrn: linkedin.personUrn,
          visibility: "PUBLIC",
          showLink: false,
          linkUrl: "",
          linkTitle: "",
          text,
          mediaUrls: urls,
          mediaMimes: media.map((m) => m.mime),
        }),
      );
    } else {
      out.push({ channel: "x", payload: { text: text.trim(), ...(urls.length > 0 ? { mediaUrls: urls } : {}) } });
    }
  }
  return out;
}

export { metaPostTitle as postTitle };

/** "Schedule 3 posts" / "Schedule 1 post". */
export function scheduleVerb(n: number): string {
  return `Schedule ${n} ${n === 1 ? "post" : "posts"}`;
}

/** The sentence under the confirm title: what goes where, that it is public, and what it costs. `xPeaks` is the quoted cost of the X post, or 0/null. */
export function confirmSentence(channels: readonly string[], names: (c: string) => string, xPeaks: number | null): string {
  const list = channels.map(names);
  const where = list.length <= 1 ? (list[0] ?? "") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
  const cost =
    xPeaks && channels.includes("x")
      ? `Your text is used as written. The X post uses ${xPeaks.toLocaleString("en-US")} Peaks; the rest are free.`
      : "Your text is used as written, so scheduling is free.";
  return `${where}. They go out publicly at the time you pick. ${cost}`;
}

/** The Peaks the schedule costs: only X carries a price today. 0 = free. `null` when X is ticked and its price cannot be read. */
export function schedulePrice(channels: readonly string[], xPeaks: number | null | undefined): number | null {
  if (!channels.includes("x")) return 0;
  return typeof xPeaks === "number" ? xPeaks : null;
}

/** "Publish to 3 channels now" / "Publish to 1 channel now". */
export function publishVerb(n: number): string {
  return `Publish now to ${n} ${n === 1 ? "channel" : "channels"}`;
}

/** The sentence under the Publish now confirm: it is public at once, as written, and what it costs. `names` are the channels' own names. */
export function publishConfirmSentence(names: readonly string[], xPeaks: number | null): string {
  const where = names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  const cost = xPeaks && names.includes("X") ? `The X post uses ${xPeaks.toLocaleString("en-US")} Peaks; the rest are free.` : "It is free.";
  return `${where}. Your text goes out publicly at once, as written. ${cost}`;
}

/** The line after every channel took the post: "Published to Facebook and Instagram." */
export function publishedTitle(names: readonly string[]): string {
  const list = names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `Published to ${list}.`;
}
