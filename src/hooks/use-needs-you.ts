"use client";

import { useQuery } from "@tanstack/react-query";
import { getNeedsYou, type NeedsYouWire } from "@/lib/api/console-home";
import { useAuth } from "@/providers/auth-provider";

/**
 * ONE hook for "Needs you" (Console redesign, rule E8). The header pill, Home and every pillar home read it.
 *
 * SOURCE: GET /v1/needs-you (api row CB-2). The api merges the Home summary's rail, the attention alerts and the content needs-ok list,
 * and counts the Inbox conversations, leads and Google reviews that wait. This hook only maps that answer; it merges nothing.
 *
 * RULES: a failed read, or an answer whose summary or attention source could not be read, is `status: "error"` and `total: null`
 * (rendered "?"), never 0 (E1). `total` is the sum of the slices in `byPillar` (E8): decisions and fixes only, queues stay in
 * `alsoWaiting`. A queue count the api cannot read is `null` (render "?" or hide, never 0); its reason is in `alsoWaitingReasons`.
 */
export type Pillar = "content" | "studio" | "growth" | "commerce" | "presence" | "inbox" | "leads" | "website" | "account";

export const NEEDS_YOU_PILLARS: readonly Pillar[] = ["content", "studio", "growth", "commerce", "presence", "inbox", "leads", "website", "account"];

export interface NeedsYouItem {
  id: string;
  pillar: Pillar;
  /** A decision to make, or something broken to fix. */
  kind: "decision" | "fix";
  title: string;
  /** One line of detail, in the merchant's words. */
  meta?: string;
  /** Where the verb goes. */
  href: string;
  /** The verb on the button: Review, Reconnect, Approve... */
  verb: string;
  /** ISO time it started waiting, when the api's source says. The age is already folded into `meta`. */
  since?: string;
  /** A grouped row: how many things it stands for, and their ids (for the detail page). */
  count?: number;
  ids?: string[];
  /** The count stopped at what was read ("50+ posts need a fix"). */
  atLeast?: boolean;
}

/** One Home row per pillar, as the api groups it. */
export interface NeedsYouGroup {
  pillar: Pillar;
  count: number;
  titles: string[];
  more: number;
  href: string;
  verb: string;
  since?: string;
  /** A row in the pillar has a count that stopped at what was read. */
  atLeast?: boolean;
}

export interface AlsoWaiting {
  inbox: number | null;
  leads: number | null;
  comments: number | null;
  googleReviews: number | null;
}

export interface NeedsYou {
  /** Sum of every slice; `null` when a source could not be read (show "?"). */
  total: number | null;
  /** The deduped rows, for pillar homes. */
  byPillar: Record<Pillar, NeedsYouItem[]>;
  /** One row per pillar for Home; null when the api sent none (an older api), and Home lists `byPillar` instead. */
  groups: NeedsYouGroup[] | null;
  alsoWaiting: AlsoWaiting;
  /** The Needs your OK page's own count (its list length). Absent or null when it could not be read: its badge then shows nothing, never a row count. */
  needsOkCount?: number | null;
  /** `needsOkCount` is null because this person does not look after Content (Settings > Team), not because it could not be read. */
  needsOkHidden?: true;
  /** ONE count of what waits on the merchant in Content (the queue plus fixes and other decisions outside it), the Content badge's number. Absent or null when it could not be read. */
  contentWaiting?: number | null;
  /** `contentWaiting` stopped at a cap: show "at least". */
  contentWaitingAtLeast?: boolean;
  /** Why a null `alsoWaiting` count could not be read (not connected, failed), in the merchant's words. */
  alsoWaitingReasons: Partial<Record<keyof AlsoWaiting, string>>;
  /** A queue count that stopped at a cap: show "at least". */
  alsoWaitingAtLeast: Partial<Record<keyof AlsoWaiting, true>>;
  alsoWaitingHidden: Array<keyof AlsoWaiting>;
  /** False when the api says the waiting listing changes could not be read (`sources.presence`): the Presence badges then say so, never hide. Absent/true otherwise (an editor is not asked). */
  presenceReadable?: boolean;
  status: "ok" | "error" | "loading";
  refetch: () => void;
}

export function emptyByPillar(): Record<Pillar, NeedsYouItem[]> {
  return Object.fromEntries(NEEDS_YOU_PILLARS.map((p) => [p, [] as NeedsYouItem[]])) as Record<Pillar, NeedsYouItem[]>;
}


/** "waiting 3 days": how long a thing has waited. Empty when the source gave no time, or the time is in the future. */
export function waitingFor(since: string | null | undefined, now: Date = new Date()): string {
  if (!since) return "";
  const t = new Date(since).getTime();
  if (Number.isNaN(t)) return "";
  const hours = Math.floor((now.getTime() - t) / 3_600_000);
  if (hours < 0) return "";
  if (hours < 1) return "waiting less than an hour";
  if (hours < 24) return `waiting ${hours} ${hours === 1 ? "hour" : "hours"}`;
  const days = Math.floor(hours / 24);
  return `waiting ${days} ${days === 1 ? "day" : "days"}`;
}

/**
 * Pure: the api's answer as the hook's value. An answer whose `total` is null (the summary or the attention read failed) is an error,
 * and a pillar the api left out is an empty list, not a missing key. Exported for tests.
 */
export function mapNeedsYou(answer: NeedsYouWire | undefined, failed: boolean, now: Date = new Date()): Omit<NeedsYou, "refetch"> {
  const byPillar = emptyByPillar();
  if (answer) {
    for (const p of NEEDS_YOU_PILLARS) {
      byPillar[p] = (answer.byPillar[p] ?? []).map((it) => {
        const age = waitingFor(it.since, now);
        const meta = [it.meta, age].filter(Boolean).join(" · ");
        return { id: it.id, pillar: it.pillar, kind: it.kind, title: it.title, ...(meta ? { meta } : {}), href: it.href, verb: it.verb, ...(it.since ? { since: it.since } : {}), ...(it.count ? { count: it.count } : {}), ...(it.ids?.length ? { ids: it.ids } : {}), ...(it.atLeast ? { atLeast: true } : {}) };
      });
    }
  }
  const unreadable = failed || (answer !== undefined && answer.total === null);
  return {
    total: unreadable || !answer ? null : answer.total,
    byPillar,
    groups: answer?.groups ? answer.groups.map((g) => ({ pillar: g.pillar, count: g.count, titles: g.titles, more: g.more, href: g.href, verb: g.verb, ...(g.since ? { since: g.since } : {}), ...(g.atLeast ? { atLeast: true } : {}) })) : null,
    needsOkCount: answer?.needsOkCount,
    needsOkHidden: answer?.needsOkHidden,
    contentWaiting: answer?.contentWaiting,
    contentWaitingAtLeast: answer?.contentWaitingAtLeast === true,
    alsoWaiting: answer?.alsoWaiting ?? { inbox: null, leads: null, comments: null, googleReviews: null },
    alsoWaitingReasons: answer?.alsoWaitingReasons ?? {},
    alsoWaitingAtLeast: answer?.alsoWaitingAtLeast ?? {},
    alsoWaitingHidden: answer?.alsoWaitingHidden ?? [],
    presenceReadable: answer?.sources?.presence !== false,
    status: unreadable ? "error" : answer ? "ok" : "loading",
  };
}

export const needsYouKey = (businessId: string | undefined) => ["needs-you", businessId ?? "none"] as const;

/** See the file comment. `refetch` retries the one read. */
export function useNeedsYou(): NeedsYou {
  const { business } = useAuth();
  const q = useQuery({
    queryKey: needsYouKey(business?._id),
    queryFn: getNeedsYou,
    enabled: Boolean(business?._id),
    // The sources move on cron cadence (the Home summary and the attention bell poll at a minute), so a faster beat buys nothing.
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
  // A failed refetch keeps the last good answer in `data`; the pill must not keep showing it as fresh.
  const built = mapNeedsYou(q.data, q.isError);
  return { ...built, refetch: () => void q.refetch() };
}
