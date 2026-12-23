import type { AudienceChannel, AudienceChannelGap, AudienceResolutionResponse } from "@/lib/api/audiences";
import { attributeLabel, REACH_FORMAT } from "@/lib/audience-library-rules";

import { formatInBusinessZone } from "@/lib/zoned-format";
/**
 * One line of "Can each channel reach them?" (Growth › Audiences › one audience), worked out from what the api already says about a
 * channel: the stored entry (`AudienceChannel`) and, once asked, the resolution response. Pure, so every state the design draws is a test.
 *
 * ★THE FIT WORDS ARE OURS, NOT THE API'S, AND THEY ONLY RESTATE ITS NUMBERS: a size it counted, a size it masked under the channel's
 * floor, and the attributes the channel could not express. "Good fit" = counted, nothing lost. "Looser than asked" = counted but something
 * was lost, so the channel will reach MORE people than the audience says. "Too loose" = nothing counted and something lost. "Too few" =
 * under the channel's floor. No word when we have no size and nothing was lost: that is not a verdict.
 * ★NOT CHECKED SAYS NOT CHECKED, never a size of 0 and never "doesn't work".
 */
export type ChannelAction = "check" | "check_again" | "try_again" | "connect" | "reconnect" | null;
export type FitTone = "ok" | "med" | "high";

export interface ChannelRowView {
  title: string;
  detail: string;
  fit: { label: string; tone: FitTone } | null;
  action: ChannelAction;
  /** Names the part of the audience this channel could not match, for the line under the title. */
  lost: string[];
}

/** The apps by their own names: one api channel, two apps. */
export const CHANNEL_NAME: Record<string, string> = { linkedin: "LinkedIn", x: "X", meta: "Instagram and Facebook", google_ads: "Google" };
/** Which official logos sit beside a channel's row. */
export const CHANNEL_LOGOS: Record<string, string[]> = { linkedin: ["linkedin"], x: ["x"], meta: ["instagram", "facebook"], google_ads: ["google_search"] };
/** The channels the design lists, in its order. Every one has an implemented adapter in the api (`adapters/audience`). */
export const REACH_CHANNELS = ["linkedin", "meta", "google_ads", "x"] as const;

export const channelName = (platform: string): string => CHANNEL_NAME[platform] ?? platform;

const joinWords = (words: string[]): string => (words.length <= 1 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} or ${words[words.length - 1]}`);

/**
 * "job or company size": the attributes a channel has NO way to say, in the merchant's words, each once.
 * ★ONLY `unsupported` GAPS, because only they widen the audience: the channel reaches people the description does not ask for. A value it could not bind
 * (one job title it has no match for) is a different fact, described by `valueGapWords`, and does not make the fit "looser than asked".
 */
export function lostWords(gaps: ReadonlyArray<Pick<AudienceChannelGap, "attribute"> & { unsupported?: boolean }>): string[] {
  return [...new Set(gaps.filter((g) => g.unsupported !== false).map((g) => attributeLabel(g.attribute).toLowerCase()))];
}

/** "job: “Head of travel” (no exact match)": the values a channel could not bind, each with its own reason, as the old card said. */
export function valueGapWords(gaps: ReadonlyArray<AudienceChannelGap>): string[] {
  return gaps
    .filter((g) => !g.unsupported && g.values.length > 0)
    .map((g) => `${attributeLabel(g.attribute).toLowerCase()}: ${g.values.map((v) => `“${v.value}”${v.reason ? ` (${v.reason})` : ""}`).join(", ")}`);
}

const day = (iso: string | undefined): string | undefined => {
  if (!iso) return undefined;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? undefined : formatInBusinessZone(d, "en-GB", { day: "numeric", month: "short" });
};

type Size = { kind: "counted"; n: number } | { kind: "few" } | { kind: "none" };

function sizeOfKnown(c: AudienceChannel): Size {
  if (c.belowFloor || (c.reachSupported && c.reachValue === 0)) return { kind: "few" };
  if (c.reachSupported && typeof c.reachValue === "number") return { kind: "counted", n: c.reachValue };
  return { kind: "none" };
}
function sizeOfAnswer(r: { reach?: { supported: boolean; value?: number; belowFloor?: boolean } }): Size {
  const reach = r.reach;
  if (!reach) return { kind: "none" };
  if (reach.belowFloor || (reach.supported && reach.value === 0)) return { kind: "few" };
  if (reach.supported && typeof reach.value === "number") return { kind: "counted", n: reach.value };
  return { kind: "none" };
}

function fitOf(size: Size, lost: number): ChannelRowView["fit"] {
  if (size.kind === "few") return { label: "Too few", tone: "high" };
  if (size.kind === "counted") return lost === 0 ? { label: "Good fit", tone: "ok" } : { label: "Looser than asked", tone: "med" };
  return lost > 0 ? { label: "Too loose", tone: "high" } : null;
}

function titleOf(platform: string, size: Size): string {
  const name = channelName(platform);
  if (size.kind === "counted") return `${name} · ${REACH_FORMAT.format(size.n)} people`;
  if (size.kind === "few") return `${name} · too few to count`;
  return `${name} · no size given`;
}

export type Asking =
  | { state: "idle" }
  | { state: "pending" }
  | { state: "error"; code?: string }
  | { state: "answer"; data: AudienceResolutionResponse };

export interface ChannelRowInput {
  platform: string;
  /** The stored entry the library already carries; absent = nobody has asked this channel. */
  known: AudienceChannel | undefined;
  asking: Asking;
  /** The audience has a hypothesis a channel can be asked to re-express; false = read off a campaign. */
  canCheck: boolean;
}

export function channelRowView({ platform, known, asking, canCheck }: ChannelRowInput): ChannelRowView {
  const name = channelName(platform);
  const checkAction: ChannelAction = canCheck ? (known ? "check_again" : "check") : null;
  const last = known ? sizeOfKnown(known) : undefined;
  const lastDay = day(known?.resolvedAt);

  if (asking.state === "pending") {
    return { title: known && last ? titleOf(platform, last) : `${name} · checking`, detail: `Asking ${name}…`, fit: null, action: null, lost: [] };
  }

  if (asking.state === "error") {
    const code = asking.code;
    if (code === "RATE_LIMITED") return { title: `${name} · busy`, detail: "Too many checks just now. Try again in a few minutes.", fit: null, action: "try_again", lost: [] };
    if (code === "PLATFORM_UNSUPPORTED") return { title: `${name} · can't be checked here`, detail: `We can't build audiences for ${name} yet.`, fit: null, action: null, lost: [] };
    return {
      title: known && last ? titleOf(platform, last) : `${name} · no answer`,
      detail: known ? "No answer just now. The last answer still shows." : "No answer just now. Nothing was changed.",
      fit: null,
      action: "try_again",
      lost: [],
    };
  }

  if (asking.state === "answer") {
    const a = asking.data;
    if (!a.available) {
      if (a.code === "NOT_CONNECTED") return { title: `${name} · not connected`, detail: "Connect it to check", fit: null, action: "connect", lost: [] };
      if (a.code === "NEEDS_REAUTH") {
        return { title: known && last ? titleOf(platform, last) : `${name} · sign in again`, detail: lastDay ? `Sign in again to check. The last answer, from ${lastDay}, may be out of date` : "Sign in again to check", fit: null, action: "reconnect", lost: [] };
      }
      const retry = a.code === "PROVIDER_FAILED" || a.code === "TIMED_OUT" || a.code === "TOKEN_FAILED";
      // Not every refusal is a fault: "this audience has no match on X" is the answer.
      return {
        title: retry ? (known && last ? titleOf(platform, last) : `${name} · no answer`) : `${name} · can't be checked here`,
        detail: retry ? "The last answer still shows" : a.message,
        fit: null,
        action: retry ? "try_again" : null,
        lost: lostWords(a.gaps),
      };
    }
    const size = sizeOfAnswer(a.resolution);
    const lost = lostWords(a.gaps);
    const matched = [...new Set((a.resolution.basis ?? []).map((b) => attributeLabel(b.attribute).toLowerCase()))];
    const parts: string[] = [];
    if (matched.length > 0) parts.push(`Matches on ${joinWords(matched)}`);
    if (lost.length > 0) parts.push(`${name} couldn't match ${joinWords(lost)}`);
    for (const v of valueGapWords(a.gaps)) parts.push(`${name} couldn't find ${v}`);
    if (size.kind === "few") parts.push("under what it will count");
    const when = day(a.resolution.resolvedAt);
    if (when) parts.push(`checked ${when}`);
    if (a.refreshFailed) parts.push(`couldn't ask ${name} again, so this is what we had`);
    else if (a.stale && a.rematerialisable) parts.push("worked out by an older version of us");
    // ★A REFRESH THAT FAILED BECAUSE THE CHANNEL IS NOT CONNECTED (OR NEEDS SIGNING IN AGAIN) HAS ONE FIX, AND IT IS THE CONNECT BUTTON.
    const failedCode = a.refreshFailed?.code;
    const action: ChannelAction = failedCode === "NOT_CONNECTED" ? "connect" : failedCode === "NEEDS_REAUTH" ? "reconnect" : canCheck ? "check_again" : null;
    return { title: titleOf(platform, size), detail: parts.join(" · "), fit: fitOf(size, lost.length), action, lost };
  }

  // idle: only what the library already carries
  if (!known || !last) return { title: `${name} · not checked`, detail: `Find out how many of them ${name} can reach`, fit: null, action: checkAction, lost: [] };
  const lostN = known.droppedAttributes;
  const parts: string[] = [];
  if (lostN > 0) parts.push(`${lostN} thing${lostN === 1 ? "" : "s"} ${name} can't express`);
  if (lastDay) parts.push(`checked ${lastDay}`);
  if (known.stale && known.rematerialisable) parts.push("may be out of date");
  return { title: titleOf(platform, last), detail: parts.join(" · ") || "Checking spends no ad budget", fit: fitOf(last, lostN), action: checkAction, lost: [] };
}
