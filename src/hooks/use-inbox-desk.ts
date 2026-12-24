"use client";

import { holdTeamZoneFor, isKnownZone, setTeamTimeZone, teamTimeZone, teamZoneFrom } from "@/lib/team-time-zone";
import { useEffect, useRef, useState } from "react";
import { deskKeys, useDeskSettings, useWaOrderOnlyOn } from "./use-desk-settings";

export { deskKeys, useDeskSettings, useWaOrderOnlyOn };
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { WA_KEY } from "@/hooks/use-wa-marketing";
import { api } from "@/lib/api";
import { deskTagsQuery } from "@/lib/nav-queries";
import { useAuth } from "@/providers/auth-provider";
import type { TeamZoneResponse, DeskNote, DeskSettings, DeskSettingsResponse, DeskTag, Priority, SavedView, SavedViewFilters, TeamMemberRef, ThreadAssignee, Viewer, WhatsappOrderOnly } from "@/lib/inbox-desk";
import { PING_EVERY_MS, patchFromForm } from "@/lib/inbox-desk";
import { chatAssistant, type Channel, type ChatAssistant } from "@/lib/inbox-view";

/** The Inbox team desk's client (I3a): `/v1/inbox-desk/*`. One settings query, so the Inbox, Autopilot and the form read the same pause. */

const BASE = "/v1/inbox-desk";
const threadPath = (threadId: string) => `${BASE}/threads/${encodeURIComponent(threadId)}`;

/**
 * The team's clock: the zone every Inbox and Create time is shown in, and whether the answer is in. The business's own zone (the team hours are hours on it); with none known, `zone` is only a HELD PLACEHOLDER (UTC) that no screen may read as the business's clock. ★A screen that DRAWS or WRITES a time checks `ready` and `unset` first and shows its reading / Retry / pick-a-zone state instead (the calendar and Create do); the Inbox's day groups below are the one reader of the placeholder, and a business with no zone sees the dashboard-wide "Pick your business time zone" prompt beside them. Never the browser's zone.
 * ★SET DURING RENDER on purpose: it is a derived constant the formatters read, and children of the pane must see the new zone in the same pass that learns it.
 * ★`state` says what is known: "loading" until the settings answered, "failed" when they could not be read (a screen that makes a time out of a typed one must not guess the zone),
 * "no-business" when there is no business to ask about. A zone is only set from an ANSWER, never from "not loaded yet"; a different business drops the held zone first.
 */
export type TeamClockState = "loading" | "ready" | "failed" | "no-business";
export function useTeamClock(): { zone: string; ready: boolean; state: TeamClockState; /** Where the zone came from: "chosen" (Settings), "store" or "owner" (derived), null when unknown or not answered. */ source: "chosen" | "store" | "owner" | "country" | null; /** The api answered and the business has NO zone (none chosen, none derived): `zone` is then only the held placeholder, and a screen that writes a time must ask for one. */ unset: boolean; /** The real business this clock is for, null when none is picked. */ businessKey: string | null; retry: () => void } {
  const { business, isLoading: authLoading } = useAuth();
  const biz = business?._id ?? "none";
  // ★ONLY the zone is read here (`/team-zone`), never the WhatsApp half of the settings: a failed Inbox read must not stop Create. Its own key, so the settings and the zone fail apart.
  const q = useQuery({
    queryKey: deskKeys.zone(biz),
    queryFn: () => api.get<TeamZoneResponse>(`${BASE}/team-zone`),
    enabled: Boolean(business?._id),
    staleTime: 30_000,
  });
  holdTeamZoneFor(biz);
  // the zone returned is THIS business's own answer, never read back from the shared holder (a sibling must not be able to change what this hook returns)
  const own = q.data ? teamZoneFrom(q.data.hoursTimeZone, q.data.businessTimeZone) : null;
  if (own) setTeamTimeZone(own);
  // while auth is still resolving there is no business YET: that is loading, not "no business"
  const state: TeamClockState = !business?._id ? (authLoading ? "loading" : "no-business") : q.data ? "ready" : q.isError ? "failed" : "loading";
  const unset = Boolean(q.data) && !isKnownZone(q.data?.businessTimeZone) && !isKnownZone(q.data?.hoursTimeZone);
  return { zone: own ?? teamTimeZone(), ready: state === "ready", state, unset, source: q.data?.zoneSource ?? null, businessKey: business?._id ?? null, retry: () => void q.refetch() };
}

/**
 * What a screen that DRAWS a time knows about the business's zone (see `useTeamClock`). ★A STATE, NEVER A PLACEHOLDER (owner 2026-12-23: no time in UTC, India or the browser's zone):
 * "zone" carries the real zone; "loading" (read in flight) keeps the skeleton; "unset" draws the pick-a-zone prompt; "error" draws Retry; "none" is a screen with no business open (the prompt, as unset).
 */
export type TeamZoneState = { kind: "zone"; zone: string } | { kind: "loading" } | { kind: "unset" } | { kind: "none" } | { kind: "error"; retry: () => void };
export function useTeamTimeZone(): TeamZoneState {
  const c = useTeamClock();
  if (c.state === "ready") return c.unset ? { kind: "unset" } : { kind: "zone", zone: c.zone };
  if (c.state === "failed") return { kind: "error", retry: c.retry };
  if (c.state === "no-business") return { kind: "none" };
  return { kind: "loading" };
}

/** Teammates a conversation can be assigned to (editors and above), and who "me" is. */
export function useDeskTeam(enabled = true) {
  const { org } = useAuth();
  return useQuery({
    queryKey: deskKeys.team(org?._id ?? "none"),
    queryFn: () => api.get<{ team: TeamMemberRef[]; me: string }>(`${BASE}/team`),
    enabled: enabled && Boolean(org?._id),
    staleTime: 60_000,
  });
}

export function useDeskTags() {
  const { business } = useAuth();
  const biz = business?._id ?? "none";
  return useQuery({
    ...deskTagsQuery(biz),
    enabled: Boolean(business?._id),
    staleTime: 60_000,
  });
}

// ── optimistic edits to the open conversation ───────────────────────────────────────────────────────────────────────

interface Patchable {
  assignee?: ThreadAssignee | null;
  tagIds?: string[];
  priority?: Priority;
}

/**
 * Writes `patch` into whichever thread query holds the conversation, and hands back what to put back: ONLY the fields this write
 * changed. ★An assign and a tag change can be in flight together; putting the whole old object back would undo the other one's
 * optimistic edit (or bring back one it had already rolled back).
 */
async function patchThreadCaches(qc: QueryClient, biz: string, threadId: string, patch: Patchable) {
  const keys = [
    ["wa-thread", biz, threadId],
    ["storefront-thread", biz, threadId],
  ];
  await Promise.all(keys.map((k) => qc.cancelQueries({ queryKey: k })));
  const previous = keys.map((k) => {
    const data = qc.getQueryData<Patchable>(k);
    const was: Patchable = {};
    if (data && "assignee" in patch) was.assignee = data.assignee ?? null;
    if (data && "tagIds" in patch) was.tagIds = data.tagIds ?? [];
    if (data && "priority" in patch) was.priority = data.priority ?? "normal";
    return [k, data ? was : undefined] as const;
  });
  for (const k of keys) qc.setQueryData<Patchable | undefined>(k, (data) => (data ? { ...data, ...patch } : data));
  return previous;
}

function restore(qc: QueryClient, previous: ReadonlyArray<readonly [readonly string[], Patchable | undefined]> | undefined) {
  for (const [k, was] of previous ?? []) if (was) qc.setQueryData<Patchable | undefined>(k, (data) => (data ? { ...data, ...was } : data));
}

function refreshLists(qc: QueryClient, biz: string, threadId: string) {
  void qc.invalidateQueries({ queryKey: ["wa-conversations", biz] });
  void qc.invalidateQueries({ queryKey: ["storefront-chats", biz] });
  void qc.invalidateQueries({ queryKey: ["wa-thread", biz, threadId] });
  void qc.invalidateQueries({ queryKey: ["storefront-thread", biz, threadId] });
}

/**
 * Assign, "Assign to me" or unassign. `pick` is a teammate's id, "me" or null. ★OPTIMISTIC, AND PUT BACK ON A FAILURE: the header shows
 * the new person at once and the old one again, with a message, if the api refuses.
 */
export function useAssignThread(threadId: string) {
  const qc = useQueryClient();
  const { business } = useAuth();
  const biz = business?._id ?? "none";
  return useMutation({
    mutationFn: ({ pick }: { pick: string | null; optimistic: ThreadAssignee | null }) =>
      api.put<{ ok: boolean; threadId: string; assignee: ThreadAssignee | null; changed: boolean }>(`${threadPath(threadId)}/assignee`, { assigneeId: pick }),
    onMutate: async ({ optimistic }) => ({ previous: await patchThreadCaches(qc, biz, threadId, { assignee: optimistic }) }),
    onError: (_e, _v, ctx) => restore(qc, ctx?.previous),
    onSettled: () => refreshLists(qc, biz, threadId),
  });
}

/** The conversation's tags as a whole list (the api replaces them). Optimistic, put back on a failure. */
export function useSetThreadTags(threadId: string) {
  const qc = useQueryClient();
  const { business } = useAuth();
  const biz = business?._id ?? "none";
  return useMutation({
    mutationFn: (tagIds: string[]) => api.put<{ tagIds: string[] }>(`${threadPath(threadId)}/tags`, { tagIds }),
    onMutate: async (tagIds) => ({ previous: await patchThreadCaches(qc, biz, threadId, { tagIds }) }),
    onError: (_e, _v, ctx) => restore(qc, ctx?.previous),
    onSettled: () => refreshLists(qc, biz, threadId),
  });
}

/** Flag a conversation high priority, or back to normal (SA-10). Optimistic, and put back on a failure. */
export function useSetPriority(threadId: string) {
  const qc = useQueryClient();
  const { business } = useAuth();
  const biz = business?._id ?? "none";
  return useMutation({
    mutationFn: (priority: Priority) => api.put<{ ok: boolean; priority: Priority; changed: boolean }>(`${threadPath(threadId)}/priority`, { priority }),
    onMutate: async (priority) => ({ previous: await patchThreadCaches(qc, biz, threadId, { priority }) }),
    onError: (_e, _v, ctx) => restore(qc, ctx?.previous),
    onSettled: () => refreshLists(qc, biz, threadId),
  });
}

/**
 * Who else has this conversation open (SA-10). While `threadId` is set and the tab is visible it pings every {@link PING_EVERY_MS}, tells the api
 * whether the person is typing, and returns the OTHER people the api names. ★A HIDDEN TAB DOES NOT PING (a tab left open overnight is not
 * "viewing"), the ping stops when the conversation closes, and closing sends a best-effort leave. A failed ping keeps the last answer and is not an error.
 */
export function usePresence(threadId: string | null, replying: boolean): Viewer[] | null {
  const { business } = useAuth();
  const [seen, setSeen] = useState<{ threadId: string; viewers: Viewer[] } | null>(null);
  const replyingRef = useRef(replying);
  // read by the next ping, so typing does not restart the interval
  useEffect(() => {
    replyingRef.current = replying;
  }, [replying]);
  const biz = business?._id;
  useEffect(() => {
    if (!threadId || !biz) return;
    let stopped = false;
    const ping = async () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      try {
        const r = await api.put<{ viewers: Viewer[] }>(`${threadPath(threadId)}/presence`, { replying: replyingRef.current });
        if (!stopped) setSeen({ threadId, viewers: r.viewers ?? [] });
      } catch {
        // keep what was shown: a missed ping is not worth a message
      }
    };
    void ping();
    const timer = setInterval(() => void ping(), PING_EVERY_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void ping();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      void api.delete(`${threadPath(threadId)}/presence`).catch(() => undefined);
    };
  }, [threadId, biz]);
  // ★never another conversation's people: the answer is kept with the thread it was for. null = not answered yet (the thread's own list stands in)
  return seen && seen.threadId === threadId ? seen.viewers : null;
}

// ── saved views (SA-10) ─────────────────────────────────────────────────────────────────────────────────────────────

export function useSavedViews() {
  const { business } = useAuth();
  const biz = business?._id ?? "none";
  return useQuery({
    queryKey: deskKeys.views(biz),
    queryFn: () => api.get<{ views: SavedView[]; max: number }>(`${BASE}/views`),
    enabled: Boolean(business?._id),
    staleTime: 60_000,
  });
}

export function useViewAdmin() {
  const qc = useQueryClient();
  const { business } = useAuth();
  const biz = business?._id ?? "none";
  const done = () => void qc.invalidateQueries({ queryKey: deskKeys.views(biz) });
  return {
    save: useMutation({ mutationFn: (v: { name: string; filters: SavedViewFilters }) => api.post<SavedView>(`${BASE}/views`, v), onSuccess: done }),
    remove: useMutation({ mutationFn: (id: string) => api.delete<{ deleted: boolean }>(`${BASE}/views/${encodeURIComponent(id)}`), onSuccess: done }),
  };
}

// ── notes ───────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface NotesResponse {
  notes: DeskNote[];
  label: string;
  me: string;
}

export function useThreadNotes(threadId: string | null) {
  const { business } = useAuth();
  const biz = business?._id ?? "none";
  return useQuery({
    queryKey: deskKeys.notes(biz, threadId ?? ""),
    queryFn: () => api.get<NotesResponse>(`${threadPath(threadId!)}/notes`),
    enabled: Boolean(business?._id && threadId),
    refetchInterval: 30_000,
  });
}

export function useAddNote(threadId: string) {
  const qc = useQueryClient();
  const { business } = useAuth();
  const biz = business?._id ?? "none";
  return useMutation({
    mutationFn: (note: string | { body: string; mentions?: string[] }) => {
      const { body, mentions } = typeof note === "string" ? { body: note, mentions: undefined } : note;
      return api.post<{ note: DeskNote; duplicate: boolean }>(`${threadPath(threadId)}/notes`, { body, ...(mentions && mentions.length > 0 ? { mentions } : {}) });
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: deskKeys.notes(biz, threadId) }),
  });
}

export function useDeleteNote(threadId: string) {
  const qc = useQueryClient();
  const { business } = useAuth();
  const biz = business?._id ?? "none";
  return useMutation({
    mutationFn: (noteId: string) => api.delete<{ ok: boolean }>(`${BASE}/notes/${encodeURIComponent(noteId)}`),
    onSettled: () => void qc.invalidateQueries({ queryKey: deskKeys.notes(biz, threadId) }),
  });
}

// ── settings, the pause and tags (admin) ────────────────────────────────────────────────────────────────────────────

export function useSaveDeskSettings() {
  const qc = useQueryClient();
  const { business } = useAuth();
  const biz = business?._id ?? "none";
  return useMutation({
    mutationFn: (form: Parameters<typeof patchFromForm>[0]) => api.put<{ settings: DeskSettings }>(`${BASE}/settings`, patchFromForm(form)),
    // returned, so the save settles only once the form has the saved values to show
    // the team hours hold the team's zone: the clock Create and the Inbox are on is read again too
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: deskKeys.settings(biz) }), qc.invalidateQueries({ queryKey: deskKeys.zone(biz) })]),
  });
}

/** Pause or resume the shopper assistant. ★Optimistic, and the switch reads the server again once it settles. */
export function useSetAiPause() {
  const qc = useQueryClient();
  const { business } = useAuth();
  const biz = business?._id ?? "none";
  const key = deskKeys.settings(biz);
  return useMutation({
    mutationFn: (paused: boolean) => api.post<{ paused: boolean; changed: boolean }>(`${BASE}/ai-pause`, { paused }),
    onMutate: async (paused) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<DeskSettingsResponse>(key);
      if (previous) qc.setQueryData<DeskSettingsResponse>(key, { ...previous, settings: { ...previous.settings, aiPaused: paused } });
      return { previous };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.previous) qc.setQueryData(key, ctx.previous);
    },
    // the Shopper assistant's "Where it's on" card quotes the pause
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: key });
      void qc.invalidateQueries({ queryKey: ["commerce-console", "assistant-where"] });
      // ★ the pause decides the cart button's hiddenReason ("assistant_paused") and whatsappReady: the cart status refetches too (review round 3, 2026-12-24)
      void qc.invalidateQueries({ queryKey: [WA_KEY] });
    },
  });
}

/** What may be said about the assistant on a chat of this channel, from the same settings read. */
export function useChatAssistant(channel: Channel): ChatAssistant {
  const orderOnly = useWaOrderOnlyOn();
  const { data } = useDeskSettings();
  return chatAssistant(channel, orderOnly, data?.whatsappOrderOnly?.keepOtherChatsOut === true);
}

/** Save ONE of the two "WhatsApp replies" switches. ★Not optimistic: a switch moves only once the api has answered with the saved value. */
export function useSetWhatsappOrderOnly() {
  const qc = useQueryClient();
  const { business } = useAuth();
  const biz = business?._id ?? "none";
  return useMutation({
    mutationFn: (patch: Partial<WhatsappOrderOnly>) => api.post<{ whatsappOrderOnly: WhatsappOrderOnly }>(`${BASE}/whatsapp-order-only`, patch),
    // the business the save was made for, even if another is picked before it answers
    onMutate: () => ({ key: deskKeys.settings(biz) }),
    onSuccess: async (res, _patch, ctx) => {
      // a read started before the save must not put the old value back
      await qc.cancelQueries({ queryKey: ctx.key });
      qc.setQueryData<DeskSettingsResponse>(ctx.key, (old) => (old ? { ...old, whatsappOrderOnly: res.whatsappOrderOnly } : old));
    },
    onSettled: (_r, _e, _v, ctx) => {
      void qc.invalidateQueries({ queryKey: ctx?.key ?? deskKeys.settings(biz) });
      // the Shopper assistant's "Where it's on" card quotes "Order messages only"
      void qc.invalidateQueries({ queryKey: ["commerce-console", "assistant-where"] });
      // ★ "Order messages only" is the inbox-only mode behind hiddenReason "quiet_number": the cart status refetches too
      void qc.invalidateQueries({ queryKey: [WA_KEY] });
    },
  });
}

export function useTagAdmin() {
  const qc = useQueryClient();
  const { business } = useAuth();
  const biz = business?._id ?? "none";
  const done = () => {
    void qc.invalidateQueries({ queryKey: deskKeys.tags(biz) });
    // a renamed or deleted tag is on rows
    void qc.invalidateQueries({ queryKey: ["wa-conversations", biz] });
    void qc.invalidateQueries({ queryKey: ["storefront-chats", biz] });
  };
  return {
    create: useMutation({ mutationFn: (name: string) => api.post<DeskTag>(`${BASE}/tags`, { name }), onSuccess: done }),
    rename: useMutation({ mutationFn: ({ id, name }: { id: string; name: string }) => api.patch<DeskTag>(`${BASE}/tags/${encodeURIComponent(id)}`, { name }), onSuccess: done }),
    remove: useMutation({ mutationFn: (id: string) => api.delete<{ deleted: boolean }>(`${BASE}/tags/${encodeURIComponent(id)}`), onSuccess: done }),
  };
}
