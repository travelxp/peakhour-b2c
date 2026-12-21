"use client";

import { useInfiniteQuery, useQuery, type InfiniteData } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { AutoWriteChannel } from "@/lib/content-needs-ok";

/**
 * Data hooks and wire types for "Needs your OK". The page reads ONE list, GET /v1/content/needs-ok/queue, which the api orders
 * (goes out soonest, then posts that lose value if late, then the likeliest to sell) and scopes to the session's org and business.
 * Every count on the page (tiles, chips, sidebar badge) comes from that one answer, so they cannot disagree.
 */

export type NeedsOkKind = "batch" | "news" | "idea" | "draft";
export type NeedsOkOrigin = "peakhour" | "sent";
export type NeedsOkAction = "approve" | "snooze" | "to_drafts" | "remove" | "send_back";
export type RemoveReason = "wrong_timing" | "not_our_style" | "not_true";

export interface NeedsOkMedia {
  url: string;
  kind: "image" | "video";
  alt: string | null;
  durationSec?: number;
}

export interface NeedsOkChannel {
  /** Registry key (instagram, facebook, linkedin, x, ...). */
  channel: string;
  name: string;
  chosen: boolean;
  fit: "good" | "test" | "not_suggested" | null;
  fitWhy: string | null;
  /** "Reel", "Carousel of 3 photos": the merchant's words. */
  contentType: string | null;
  at: string | null;
  suggestedAt: string | null;
  bestTime: string | null;
  text: string;
  hook: string | null;
  hashtags: string[];
  firstComment: string | null;
  link: { url: string; domain: string; title: string | null } | null;
  media: NeedsOkMedia[];
  checks: Array<{ ok: boolean; text: string }>;
}

export interface NeedsOkRow {
  kind: NeedsOkKind;
  id: string;
  origin: NeedsOkOrigin;
  title: string;
  why: string;
  madeBy: { label: string; job?: string; sentById?: string; sentByName?: string };
  writtenAt: string | null;
  peaksSpent: number | null;
  usefulUntil: string | null;
  usefulWhy: string | null;
  goesOutAt: string | null;
  timePassed: boolean;
  snoozedUntil: string | null;
  expected: number | null;
  channels: NeedsOkChannel[];
  canDecide: boolean;
  cannotDecideWhy: string | null;
  actions: NeedsOkAction[];
}

export interface NeedsOkQueue {
  zone: string;
  total: number;
  snoozed: number;
  removed: number;
  elsewhere: { drafts: number; scheduled: number };
  failed: string[];
  items: NeedsOkRow[];
  nextCursor: string | null;
}

export interface RemovedRow {
  kind: NeedsOkKind;
  id: string;
  title: string;
  removedAt: string;
  restoreUntil: string;
  reason: string | null;
  byName: string | null;
}

export const NEEDS_OK_PAGE_SIZE = 20;

/** `["needs-ok"]` is the prefix other screens invalidate after they change a waiting row (the TikTok sheets, the reuse-set page). */
export const needsOkKeys = {
  all: ["needs-ok"] as const,
  queue: ["needs-ok", "queue"] as const,
  removed: ["needs-ok", "removed"] as const,
};

const BASE = "/v1/content/needs-ok";

/** Pages of the queue. Polls gently: crons and teammates move these rows. */
export function useNeedsOkQueue() {
  return useInfiniteQuery<NeedsOkQueue, Error, InfiniteData<NeedsOkQueue, string | null>, readonly string[], string | null>({
    queryKey: needsOkKeys.queue,
    initialPageParam: null,
    queryFn: ({ pageParam }) => api.get<NeedsOkQueue>(`${BASE}/queue`, { limit: String(NEEDS_OK_PAGE_SIZE), ...(pageParam ? { cursor: pageParam } : {}) }),
    getNextPageParam: (last) => last.nextCursor,
    refetchInterval: (q) => (q.state.error ? false : 60_000),
    refetchIntervalInBackground: false,
    staleTime: 30_000,
  });
}

/** Posts removed in the last 30 days. Read only when the section is opened. */
export function useRemovedPosts(enabled: boolean) {
  return useQuery({
    queryKey: needsOkKeys.removed,
    queryFn: () => api.get<{ items: RemovedRow[] }>(`${BASE}/removed`),
    enabled,
    staleTime: 15_000,
  });
}

type Ref = Pick<NeedsOkRow, "kind" | "id">;
const path = (r: Ref, tail: string) => `${BASE}/${r.kind}/${encodeURIComponent(r.id)}/${tail}`;

export interface ScheduledOne {
  channel: string;
  at: string;
  itemId: string;
}

/** The writes, one function each (the contract's routes). Each throws the api's error; the screen words it. */
export const needsOkApi = {
  patchChannel: (r: Ref, channel: string, body: { at?: string; chosen?: boolean }) => api.patch<NeedsOkRow>(path(r, `channels/${encodeURIComponent(channel)}`), body),
  /** `options` are for news and ideas only (Plan > News "More choices"): `remindMe` makes each channel a reminder to post it yourself. `skipLastLookNext` (news only, owners and admins) SAVES the business's choice for the news written from now on, true or false: it never changes this post, which still waits for the press of Approve. */
  approve: (r: Ref, channels: Array<{ channel: string; at: string }>, options?: { remindMe?: boolean; skipLastLookNext?: boolean }) =>
    api.post<{ scheduled: ScheduledOne[]; undoUntil: string; skipLastLookSaved?: boolean; notScheduled?: Array<{ channel: string; reason: string }> }>(path(r, "approve"), { channels, ...(options?.remindMe ? { remindMe: true } : {}), ...(options?.skipLastLookNext !== undefined ? { skipLastLookNext: options.skipLastLookNext } : {}) }),
  undoApprove: (r: Ref) => api.post<NeedsOkRow>(path(r, "undo-approve")),
  snooze: (r: Ref) => api.post<{ snoozedUntil: string }>(path(r, "snooze")),
  unsnooze: (r: Ref) => api.post<NeedsOkRow>(path(r, "unsnooze")),
  toDrafts: (r: Ref) => api.post<{ href: string }>(path(r, "to-drafts")),
  fromDrafts: (r: Ref) => api.post<NeedsOkRow>(path(r, "from-drafts")),
  remove: (r: Ref, reason?: RemoveReason) => api.post<{ restoreUntil: string }>(path(r, "remove"), reason ? { reason } : {}),
  restore: (r: Ref) => api.post<{ state: "waiting" | "draft"; href?: string }>(path(r, "restore")),
  sendBack: (r: Ref, note: string) => api.post<{ gone: true }>(path(r, "send-back"), { note }),
};

/**
 * The per-channel automatic-writing modes, from GET /v1/content/auto-write (`channels`). It shares the Settings card's cache entry (the same key and read), so a
 * change made there shows here at once, but it is read here on its own so this page does not load the whole Automatic writing card.
 * `channels` is missing until the api ships per-channel modes: the panel then names no mode, never an error.
 */
export function useAutoWriteChannels() {
  return useQuery({
    queryKey: ["content-auto-write"] as const,
    queryFn: () => api.get<{ channels?: AutoWriteChannel[] }>("/v1/content/auto-write"),
    staleTime: 30_000,
  });
}
