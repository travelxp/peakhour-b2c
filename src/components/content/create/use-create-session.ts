"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { adoptSite, hasSiteChoice, MOVED_TEXT, movedHeading, siteMoved, siteNameOf, SITE_READ_LIMIT_MS, SITE_READING, SITE_UNREAD, ENTRY_UNREAD, hostOf, mayBeGoing, NOT_CONFIRMED, publishedElsewhere, SITE_CHANGED, stillScheduled, within, TWO_SITES, type WpPublishOptions } from "@/lib/wp-publish";
import { toast } from "sonner";
import { ApiError } from "@/lib/api";
import { type ArticleSettings, contentCreate, type CreateBatchDto, type VersionEditDto } from "@/lib/api/content-create";
import { recommendPlatforms, repurpose, type PlatformRecommendation, type RepurposeQuoteTokens } from "@/lib/api/repurpose";
import { xApi } from "@/lib/api/x";
import { scheduler } from "@/lib/scheduler/client";
import { useTeamClock } from "@/hooks/use-inbox-desk";
import { zoneLabel } from "@/lib/team-time-zone";
import { convertSlot, toWallInput, wallToInstant } from "@/lib/zoned-time";
import { commitNow, isRefusal, nowBody, refreshQueued, sendAllNow, sendNow, settlePolling, type NowEntry } from "@/lib/scheduler/publish-now";
import { SENT_LIMIT_MS, wordpressSent } from "@/lib/wp-sent";
import { createKeyKeeper } from "@/lib/scheduler/idempotency-key";
import { sourceTextHash } from "@/lib/scheduler/source-hash";
import { useRoleNote } from "@/hooks/use-role-abilities";
import { buildAuthorOptions } from "@/lib/linkedin-composer";
import { channelConnections, postableChannels, providerConnection, statusNeedsReconnect, type ChannelConnection, type ChannelKey, type ConnectionState, type IntegrationsList } from "@/lib/channel-connection";
import { useContentHubIntegrations } from "@/hooks/use-content-hub-integrations";
import { useBestTimesState } from "@/components/scheduler/use-best-times";
import type { BestTimeView } from "@/lib/scheduler/best-times";
import { postTitle, fitRows, type FitRow } from "@/lib/content-create";
import {
  asComposeChannel,
  blogChannelEntry,
  blogProblems,
  isWpArticle,
  mergeArticle,
  CREATE_ORDER,
  defaultTime,
  nextSlotTime,
  type BestSlotRef,
  isLocked,
  isStale,
  originalChannel,
  originalHash,
  resultLine,
  schedulable,
  timeProblem,
  timeToUtc,
  toPageVersions,
  versionChannel,
  versionKeyOfChannel,
  versionProblems,
  type PageVersion,
  versionName,
} from "@/lib/content-create-versions";
import { BLOG_CHANNELS } from "@/lib/content-create-versions";
import { useLinkedInIdentity } from "@/app/(site)/dashboard/content/linkedin/_components/composer-identity";
import { invalidateCreateLists } from "./use-create-drafts";
import type { ComposeChannel } from "@/lib/compose-channel";
import type { CommitPlanRequest } from "@/lib/scheduler/types";

/**
 * Content > Create, the session: the original, its versions, and everything the page does with them. The api owns each version's state (`/v1/content/repurposed`);
 * this holds the words the merchant is typing, the time chosen for each version and what the last press said. Nothing here calls a provider.
 *
 * ★WHAT IS SENT IS WHAT IS SHOWN. Schedule and Publish now first SAVE the draft (so the saved words are the sent words), then commit; each version is its own scheduler plan
 * (its own time) and its own state is recorded from the scheduler item afterwards.
 */

/** `reload`: the versions were written (and charged) but could not be read back: the notice offers to read them again. `reconnect`: the fix is on Connected accounts. */
export type Notice = { tone: "good" | "info" | "warn"; bold: string; rest: string; retry?: string[]; reload?: boolean; reconnect?: boolean } | null;

export type LiveText = { kind: "text"; text: string } | { kind: "left" } | { kind: "gone" } | { kind: "locked" };

/**
 * A blog site's state under the one connection rule, for the PUBLISH GATE: a connected login stays publishable unless its status NEEDS THE MERCHANT (`statusNeedsReconnect`: expired or needs_reauth).
 * ★A status "error" is a failed sync of a working login, which the rule does not call a reconnect (RECONNECT_STATUSES leaves it out), so it must not close the gate.
 */
function blogConnection(list: IntegrationsList, provider: string): ConnectionState {
  const row = list.integrations?.find((r) => r.provider === provider);
  if (row?.connected === true && !statusNeedsReconnect(row.status)) return "connected";
  if (row && statusNeedsReconnect(row.status)) return "needs_reconnect";
  return providerConnection(list, provider);
}

export type BlogState = ConnectionState | "unknown";

export interface Session {
  text: string;
  versions: PageVersion[];
  original: PageVersion | null;
  all: PageVersion[];
  connected: ComposeChannel[];
  /** Every text channel's connection, one answer shared with Connected accounts and every other page (`lib/channel-connection.ts`); undefined while the list loads. */
  connections: Record<ChannelKey, ChannelConnection> | undefined;
  integrationsError: boolean;
  integrationsPending: boolean;
  batchId: string | null;
  loadError: { message: string; retry: () => void } | null;
  loading: boolean;
  /** The team clock every time on the page is on: the business zone, said by name ("London time") and by id. `state` "unset" = the business has no zone and nothing here can be made. */
  zone: { name: string; id: string; state: "loading" | "ready" | "failed" | "no-business" | "unset"; retry: () => void; /** Where the zone came from ("chosen" in Settings, "store" or "owner" derived, null unknown): Create says so when it is derived. */ source: "chosen" | "store" | "owner" | "country" | null };
  /** The business's best time per channel (the same read the page's lines use). */
  best: Record<string, BestTimeView>;
  curHash: string;
  stale: PageVersion[];
  fit: { rows: FitRow[]; recommendations: PlatformRecommendation[]; platformFitId: string | undefined; pending: boolean; failed: boolean };
  notice: Notice;
  /** Why a viewer cannot change anything here, or null. */
  viewerNote: string | null;
  busy: "idle" | "writing" | "saving" | "scheduling" | "publishing";
  /** The newest draft of this person, offered on an empty page: its first words and when it was saved (never a version count). */
  continueDraft: { id: string; title: string; updatedAt: string | null } | null;
  linkedin: { options: ReturnType<typeof buildAuthorOptions>; active: string | null; set: (k: string) => void; ready: boolean; /** Who LinkedIn posts as could not be read. */ failed: boolean; retry: () => void };
  /** Blog channels (WordPress, Shopify) that are connected: an article can be written for them and published to them. */
  blogConnected: string[];
  /** Each blog channel's state under the one connection rule (connected, needs_reconnect, not_connected), or "unknown" until the connections list has been read. */
  blogStates: Record<string, BlogState>;
  /** Reads the connections list again (the retry for an "unknown" blog state that failed to load). */
  retryIntegrations: () => void;
  /** The connections list could not be read. */
  integrationsFailed: boolean;
  xPeaks: number | null | undefined;
  setText: (t: string) => void;
  /** "Write for": the channel the original goes out on. The words stay; the channel checks run again on them. */
  setOriginalChannel: (channel: ComposeChannel) => void;
  setVersionText: (platform: string, t: string) => void;
  /**
   * What the box for this channel holds right now: its words, or why there is no box to put words in ("left": the page was left; "gone": the version was removed; "locked": it was scheduled
   * or published meanwhile). A rewrite that finishes late reads this, never a copy it kept, and applies only to "text".
   */
  liveTextOf: (platform: string) => LiveText;
  /** Channels with a rewrite running: Schedule and Post wait for them (a rewrite that lands after a send would be words that never went out). */
  rewriting: string[];
  markRewriting: (platform: string, on: boolean) => void;
  setVersionThread: (platform: string, parts: string[]) => void;
  setVersionTitle: (platform: string, title: string) => void;
  /** A WordPress article's publish settings: what the merchant changed. */
  setVersionSettings: (platform: string, patch: ArticleSettings) => void;
  /** "When" on an article: a chosen date and time, or now. */
  setWhen: (platform: string, chosen: boolean) => void;
  /** The merchant has the changed-site message of this article on screen. */
  seeSite: (platform: string) => void;
  /** The article's tab is showing this answer of the site. */
  showSite: (options: WpPublishOptions) => void;
  /** The business's WordPress site: what its publish settings offer. */
  wp: UseQueryResult<WpPublishOptions>;
  setVersionMedia: (platform: string, urls: string[]) => void;
  setTime: (platform: string, local: string) => void;
  problems: (v: PageVersion) => string[];
  keep: (platform: string) => Promise<void>;
  write: (platforms: string[], tokens: RepurposeQuoteTokens, how: "add" | "again" | "update") => Promise<string[]>;
  remove: (platform: string) => Promise<void>;
  /** True when the draft was saved (false: nothing to save, busy, or the save failed). */
  saveDraft: (opts?: { address?: boolean }) => Promise<boolean>;
  /** Words on the page that no saved draft holds (a new post with text, or an original or a version changed since it was saved). */
  unsaved: boolean;
  schedule: (only?: string[]) => Promise<void>;
  publish: (only?: string[]) => Promise<boolean>;
  retry: (platform: string) => Promise<void>;
  /** Read the draft again (after a write whose read-back failed). */
  reload: () => Promise<void>;
  /** An article leaves the draft for Needs your OK (a site that is not connected cannot publish it). */
  sendForApproval: (platform: string) => Promise<void>;
  dismissNotice: () => void;
  /** `address: false`: the caller rewrites the address itself, once. `keepDrafts`: the Drafts list stays open on the address. */
  startNew: (opts?: { address?: boolean; keepDrafts?: boolean }) => void;
  adoptDraft: (id: string) => void;
  /** Open a saved draft from the Drafts list: whatever is on the page is left, and the draft loads straight away (no banner). */
  openDraft: (id: string) => void;
}

const FIT_PAUSE_MS = 900;

type SentMap = Map<string, { planId: string; entry: NowEntry }>;
const sentKey = (batch: string) => `create-sent:${batch}`;
/** What a press left on the calendar that is NOT confirmed (sent, waiting or still going out), kept for this tab so a reload can still send it again instead of making a second post. */
function readSent(batch: string): SentMap {
  try {
    const raw = typeof window === "undefined" ? null : window.sessionStorage.getItem(sentKey(batch));
    return new Map(raw ? (JSON.parse(raw) as Array<[string, { planId: string; entry: NowEntry }]>) : []);
  } catch {
    return new Map();
  }
}
function writeSent(batch: string, sent: SentMap) {
  try {
    const open = [...sent.entries()].filter(([, v]) => v.entry.state === "unsent" || v.entry.state === "waiting" || v.entry.state === "queued");
    if (typeof window === "undefined") return;
    if (open.length === 0) window.sessionStorage.removeItem(sentKey(batch));
    else window.sessionStorage.setItem(sentKey(batch), JSON.stringify(open));
  } catch {
    // storage is a convenience: a full or blocked one changes nothing else
  }
}

/**
 * ★A COMMIT THAT CARRIES A WORDPRESS ARTICLE keeps its exact request from BEFORE it is sent until what it said is saved (a reload can come at any moment). The article's body is built partly from what the site said (its categories, authors, defaults),
 * so building it again can give another body, another key and a SECOND POST. The same action with the merchant's words and choices unchanged, on the same site, sends the held request again
 * under the held key; anything else holds the article once and sends the merchant to Calendar. Kept for this tab, so a reload or reopening the draft keeps it; a closed tab does not.
 */
interface WpLost {
  action: "now" | "schedule";
  /** What the merchant controls of the article (`wpIntent`). Nothing read from the site is in it. */
  intent: string;
  platforms: string[];
  key: string;
  body: CommitPlanRequest;
  fingerprint: string;
}
const lostKey = (batch: string) => `create-lost:${batch}`;
function readLost(batch: string): WpLost | null {
  try {
    const raw = typeof window === "undefined" ? null : window.sessionStorage.getItem(lostKey(batch));
    return raw ? (JSON.parse(raw) as WpLost) : null;
  } catch {
    return null;
  }
}
function writeLost(batch: string, lost: WpLost | null) {
  try {
    if (typeof window === "undefined") return;
    if (lost) window.sessionStorage.setItem(lostKey(batch), JSON.stringify(lost));
    else window.sessionStorage.removeItem(lostKey(batch));
  } catch {
    // a full or blocked storage keeps it for this page only
  }
}
const wpIntent = (v: PageVersion, when: string | null): string =>
  JSON.stringify([v.text.trim(), (v.blog?.title ?? "").trim(), Object.entries(v.blog?.publish ?? {}).filter(([, x]) => x !== undefined).sort(([a], [b]) => a.localeCompare(b)), v.mediaUrls, when]);
const siteNamedIn = (body: CommitPlanRequest): string | undefined => body.channels.find((c) => c.channel === "wordpress")?.connectionId;
const otherChannels = (channels: CommitPlanRequest["channels"]): string => JSON.stringify(channels.filter((c) => c.channel !== "wordpress"));
/** A refusal that can come before the api looks the key up (sign-in, role, rate): it says nothing about the first attempt. */
const beforeLookup = (e: unknown): boolean => e instanceof ApiError && [401, 403, 429].includes(e.status);

/** The api's words for a refused call, else ours. */
const say = (e: unknown, fallback: string): string => (e instanceof Error && e.message ? e.message.replace(/[.\s]+$/, "") : fallback);

function originalOf(text: string, channel: ComposeChannel | null, now: Date, zone: string, photo?: string, own?: BestSlotRef | null): PageVersion | null {
  if (!channel) return null;
  return {
    platform: channel,
    original: true,
    text,
    thread: null,
    whatChanged: null,
    hashtags: [],
    firstComment: null,
    mediaUrls: photo ? [photo] : [],
    state: "draft",
    writtenFromHash: null,
    edited: false,
    scheduledItemId: null,
    scheduledAt: null,
    failReason: null,
    blog: null,
    dirty: false,
    savedText: text,
    time: defaultTime(0, now, zone, own),
  };
}

export function useCreateSession({ seedText, seedPhoto, batchParam, onBatch, channel, ideaId }: { seedText: string; /** The content idea this post is written for (`?idea=`, from the Strategist): the draft is tied to it, and an idea with a draft opens that draft. */ ideaId?: string | null; /** A Drive file's public link: the post starts with it attached (Drive's "Use in a post"). */ seedPhoto?: string | null; batchParam: string | null; /** Rewrites the address in ONE step: `keepDrafts` leaves `?drafts=1` on it (a delete from the list leaves the batch but not the list). */ onBatch: (id: string | null, opts?: { keepDrafts?: boolean }) => void; channel?: string | null }): Session {
  const qc = useQueryClient();
  // The team clock (set during render). ★Nothing that turns a time into a wall string runs before the zone is KNOWN: a time written in a guessed zone and read in the real one would be hours off.
  const clock = useTeamClock();
  const { zone, state: zoneStateRaw, retry: retryZone, businessKey: bizKey, source: zoneSource } = clock;
  // ★A BUSINESS WITH NO ZONE is not "ready": the held UTC is a placeholder, and nothing here may be made, scheduled or published under it (the workspace asks the person to choose one)
  const zoneState = zoneStateRaw === "ready" && clock.unset ? "unset" : zoneStateRaw;
  const zoneReady = clock.ready && !clock.unset;
  // ★THE CHANNEL'S OWN BEST TIME BECOMES THE TIME OFFERED (TZONE, A2-20): read once for every Create channel, and waited for (it settles on an answer or a failure), so the first time is made once
  const { views: best, settled: bestSettled } = useBestTimesState(CREATE_ORDER);
  const bestRef = useRef(best);
  bestRef.current = best;
  // ★THE API'S SLOT IS ON THE CLOCK IT WORKED THE VIEW OUT ON (`view.timezone`), which is not always this page's zone (a zone changed since, or a view that is still the old one): it is moved
  // onto the page's zone with the same helper that words the line under the field, so the time offered and the time said are one. A slot with no zone of its own cannot be moved and is not offered.
  const bestFor = useCallback((platform: string): BestSlotRef | null => {
    const v = bestRef.current[platform];
    if (v?.source !== "own" || !v.best) return null;
    if (!v.timezone) return null;
    return convertSlot(v.best, v.timezone, zoneRef.current, new Date());
  }, []);
  // ★THIS page's own zone, handed to everything that turns a time into an instant (Schedule, Publish, the commit body). It is never read back from the shared holder, which a sibling
  // rendering with no business could reset: a time is committed in the zone this page was shown it in.
  const zoneRef = useRef(zone);
  zoneRef.current = zone;
  const viewerNote = useRoleNote("edit", "write, schedule or publish");
  const nowRef = useRef(new Date());
  const [orig, setOrig] = useState<PageVersion | null>(null);
  const [versions, setVersions] = useState<PageVersion[]>([]);
  const [text, setTextState] = useState(seedText);
  // ★null until the draft is READ (or made here): a batch id from the address is not a Create draft until `create` is confirmed, so no action may use it before then
  const [batchId, setBatchId] = useState<string | null>(null);
  /** The draft this page made itself (the address only caught up): its own state is newer than any read, so it is not read again. */
  const [madeHere, setMadeHere] = useState<string | null>(null);
  /** The draft the merchant just left ("Write another post"): its cached read must never fill the page again while the address catches up. */
  const [left, setLeft] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState<Session["busy"]>("idle");
  const [authorKey, setAuthorKey] = useState<string | null>(null);
  /** WHICH draft was taken into the page (not only that one was): a link to another draft is read, a re-render of this one is not. */
  const hydratedFor = useRef<string | null>(null);
  /** Bumped whenever the draft on screen is left (a new post, a business switch): an action that started before it drops its results instead of writing them onto the page that replaced it. */
  const epoch = useRef(0);
  const busyRef = useRef(false);
  const scheduleKeys = useRef(new Map<string, ReturnType<typeof createKeyKeeper>>());
  const nowKeys = useRef(new Map<string, ReturnType<typeof createKeyKeeper>>());
  const sent = useRef(new Map<string, { planId: string; entry: NowEntry }>());
  const pollTries = useRef(0);
  const [pollTick, setPollTick] = useState(0);

  // seed text arrives after mount (query string): take it once, never over the merchant's own typing
  const seeded = useRef(seedText !== "");
  useEffect(() => {
    if (!seeded.current && seedText && !batchParam) {
      seeded.current = true;
      setTextState(seedText);
    }
  }, [seedText, batchParam]);

  // ── connections, who LinkedIn posts as ──
  const integrations = useContentHubIntegrations();
  const identity = useLinkedInIdentity();
  // ★ONE ANSWER TO "CONNECTED", shared with Connected accounts and every other page (`lib/channel-connection.ts`): a channel is offered when a post can be sent to it.
  // LinkedIn's own identity read counts too: it is the proof the account answers.
  const connected = useMemo<ComposeChannel[]>(() => {
    const can = new Set<string>(postableChannels(integrations.data));
    if (identity.data) can.add("linkedin");
    return CREATE_ORDER.filter((c) => can.has(c));
  }, [integrations.data, identity.data]);
  const connections = useMemo(() => channelConnections(integrations.data), [integrations.data]);
  // ★ A3-12: a blog site's state comes from the one connection rule, so a WordPress login that needs reconnecting reads "Needs reconnecting" here too, never "not connected".
  // Until the connections list has been read a blog site's state is "unknown" (never "not connected": that would claim what nobody has read).
  const blogStates = useMemo(() => Object.fromEntries(BLOG_CHANNELS.map((c) => [c, integrations.data ? blogConnection(integrations.data, c) : "unknown"])) as Record<string, BlogState>, [integrations.data]);
  const blogConnected = useMemo(() => BLOG_CHANNELS.filter((c) => blogStates[c] === "connected"), [blogStates]);
  // the WordPress site's categories, authors and SEO plugin, read once a WordPress article is on the page
  const wpArticle = versions.find(isWpArticle);
  const wpRead = !!bizKey && blogConnected.includes("wordpress") && !!wpArticle;
  const wpMain = useQuery({
    queryKey: ["wp-publish-options", bizKey],
    enabled: wpRead,
    staleTime: 60_000,
    // read again on every visit: the site may have changed since, and the article goes to the one named here
    refetchOnMount: "always",
    // and on coming back to the tab, however recent the last read: it may have been changed in another one
    refetchOnWindowFocus: "always",
    retry: false,
    queryFn: () => within(contentCreate.wordpressOptions(), SITE_READ_LIMIT_MS),
  });
  // ★A business with two WordPress sites: the article goes to the one picked for it (the site its category or author was chosen on). With none picked, or that one gone, it is held.
  // A lost main blog (L-6) is the same case: no site is named for it, so the one picked for the article answers.
  const twoSites = wpMain.error instanceof ApiError && (wpMain.error.code === "AMBIGUOUS_CONNECTION" || wpMain.error.code === "MAIN_BLOG_DISCONNECTED");
  const picked = wpArticle?.blog?.publish?.connectionId;
  const wpPicked = useQuery({
    queryKey: ["wp-publish-options", bizKey, picked],
    enabled: wpRead && twoSites && !!picked,
    staleTime: 60_000,
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
    retry: false,
    queryFn: () => within(contentCreate.wordpressOptions(picked), SITE_READ_LIMIT_MS),
  });
  const wp = twoSites && !!picked && !(wpPicked.error instanceof ApiError && wpPicked.error.code === "CHANNEL_NOT_CONNECTED") ? wpPicked : wpMain;
  const liIdentity = identity.data;
  const authorOptions = useMemo(() => (liIdentity ? buildAuthorOptions(liIdentity) : []), [liIdentity]);
  const activeAuthor = authorKey ?? (liIdentity?.activePageId ? `org:${liIdentity.activePageId}` : authorOptions[0]?.value) ?? null;
  const authorPersonUrn = liIdentity?.person.urn;
  const author = useMemo(
    () => (authorPersonUrn && activeAuthor && authorOptions.some((o) => o.value === activeAuthor) ? { authorKey: activeAuthor, personUrn: authorPersonUrn } : null),
    [authorPersonUrn, activeAuthor, authorOptions],
  );

  // ── an existing draft ──
  // ★The draft belongs to the business it was opened under. Its read is keyed by THAT business, held in a ref: a business that drops out for a moment (null) never changes the key, so a draft
  // already on screen is never turned into a loading or an error state. A REAL switch (a different business id) leaves the draft on purpose (below), and it is never read under the other business.
  const draftBiz = useRef<string | null>(null);
  if (draftBiz.current === null && bizKey) draftBiz.current = bizKey;
  const batchBiz = draftBiz.current;
  const batchQuery = useQuery({
    queryKey: ["content-create-batch", batchBiz, batchParam],
    enabled: zoneReady && !!batchParam && madeHere !== batchParam && left !== batchParam,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    queryFn: () => contentCreate.get(batchParam!),
  });
  // ★Every read here is KEYED BY THE BUSINESS: a business switch must never offer the other business's draft, price or fit from the cache (the keys share a prefix, so invalidating by it still reaches them all).
  const latest = useQuery({
    queryKey: ["content-create-latest", bizKey],
    enabled: zoneReady && !!bizKey && !batchParam && !batchId && seedText === "" && !seedPhoto,
    staleTime: 60_000,
    retry: false,
    queryFn: () => contentCreate.latest(),
  });

  const hydrate = useCallback((dto: CreateBatchDto, keepTimes: boolean) => {
    if (!dto.create) return;
    const mapped = toPageVersions(dto.create.versions, nowRef.current, keepTimes ? [...(orig ? [orig] : []), ...versions] : [], zoneRef.current, bestFor);
    const o = mapped.find((v) => v.original) ?? null;
    setOrig(o);
    setVersions(mapped.filter((v) => !v.original));
    setTextState(o?.text ?? dto.create.originalText);
    loadedAt.current = dto.create.updatedAt;
    // ★what was sent from this draft before a reload is shown again, with its retry: an unsent or failed version is not forgotten
    const restored = readSent(dto.id);
    for (const [k, v] of restored) {
      sent.current.set(k, v);
      pressKeys.current.add(k);
    }
    setBatch(dto.id);
    if (restored.size > 0) describeNow();
  }, [orig, versions, bestFor]);

  useEffect(() => {
    if (!zoneReady || !batchQuery.data || batchQuery.data.id === left || hydratedFor.current === batchQuery.data.id) return;
    // ★2026-12-23 REPLOAD gap: a draft with no saved time spun forever; legacy rows repaired by mongodb mig 8230. A read with no time is NOT taken in: the load error with Retry shows, and the read that carries a time hydrates as any first read does.
    if (batchQuery.data.create && !batchQuery.data.create.updatedAt && !loadedAt.current) return;
    // this page wrote the batch itself (the address only caught up): what is on screen is newer than the read
    const onScreen = !!orig && batchId === batchQuery.data.id;
    // ★A link to ANOTHER draft while one is on screen: the first draft's keys, sends and times are not the second's
    if (hydratedFor.current !== null && !onScreen) {
      sent.current.clear();
      pressKeys.current.clear();
      scheduleKeys.current.clear();
      nowKeys.current.clear();
      unconfirmed.current.clear();
      pendingWritten.current = [];
      loadedAt.current = null;
      epoch.current += 1;
    }
    hydratedFor.current = batchQuery.data.id;
    if (onScreen) {
      // ★never clear the loaded time and then skip the read (that held a draft with no time): if it is somehow missing, the read's time stands in, and a save against an older time is refused as CHANGED, never lost
      if (!loadedAt.current && batchQuery.data.create) loadedAt.current = batchQuery.data.create.updatedAt;
      return;
    }
    if (batchQuery.data.create) hydrate(batchQuery.data, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per read; orig and batchId are only consulted at that moment
  }, [batchQuery.data, hydrate, zoneReady]);

  // the original on screen, for the channel it goes out on
  const batchOrigChannel = orig && batchId ? orig.platform : null;
  const origChannel: ComposeChannel | null = (batchOrigChannel ? asComposeChannel(batchOrigChannel) : null) ?? originalChannel(connected, channel);
  useEffect(() => {
    // ★NOT HELD on the best times (review): the original is made at once with the plain default time, and the effect below moves a time nobody touched onto the channel's own best time when it answers
    if (!zoneReady || orig || batchParam || !origChannel) return;
    setOrig(originalOf(text, origChannel, nowRef.current, zoneRef.current, seedPhoto ?? undefined, bestSettled ? bestFor(origChannel) : null));
  }, [zoneReady, bestSettled, orig, batchParam, origChannel, text, seedPhoto, bestFor]);
  // ★WHEN THE BEST TIMES ANSWER, every time still on its plain default moves onto the channel's own best time (the original, a hydrated draft and a repurposed version alike): a time somebody
  // picked, a scheduled or published one, and one that is not the plain default for its place are left alone. Once per business (a switch arms it again).
  const bestApplied = useRef(false);
  useEffect(() => {
    if (!zoneReady || !bestSettled || bestApplied.current) return;
    const o = orig;
    const vs = versions;
    if (!o && vs.length === 0) return; // nothing made yet: whatever is made next is made with the answer in hand
    bestApplied.current = true;
    const z = zoneRef.current;
    const at = nowRef.current;
    // ★AN EXPLICIT FLAG, not a guess from the wall string: a version is moved only when it is not locked, not scheduled and its time was never touched (picked, or held by the api)
    const plain = (t: PageVersion) => !isLocked(t.state) && !t.scheduledItemId && !t.timeTouched;
    const items: PageVersion[] = [...(o ? [o] : []), ...vs];
    const taken = new Set<string>(items.filter((t) => !plain(t)).map((t) => t.time));
    const next = new Map<PageVersion, string>();
    for (const t of items) {
      if (!plain(t)) continue;
      const slot = bestFor(t.platform);
      const time = slot ? nextSlotTime(slot, at, z) : null;
      if (time && !taken.has(time)) {
        taken.add(time);
        next.set(t, time);
      } else taken.add(t.time);
    }
    if (next.size === 0) return;
    setOrig((cur) => (cur && next.has(cur) ? { ...cur, time: next.get(cur)! } : cur));
    setVersions((cur) => cur.map((v) => (next.has(v) ? { ...v, time: next.get(v)! } : v)));
  }, [zoneReady, bestSettled, bestFor, orig, versions]);
  // The team's zone changed after times were typed (its hours were saved elsewhere): each time keeps the INSTANT it named and is shown on the new clock.
  // ★The first answer is ADOPTED, never converted from: times made before it do not exist (nothing is made until the zone is known). Times are reset ONLY when the business really changes
  // (a different real business id), to that business's own first times; a business that is briefly missing and comes back is the same business and keeps every time. A version already
  // scheduled or published is never reset (its time is what was committed); a zone change only re-shows its instant.
  const heldZone = useRef<string | null>(null);
  const resetTimes = useRef(false);
  const lastBiz = useRef<string | null>(bizKey);
  useEffect(() => {
    if (bizKey === null) return;
    if (lastBiz.current !== null && lastBiz.current !== bizKey) {
      resetTimes.current = true;
      heldZone.current = null;
    }
    lastBiz.current = bizKey;
  }, [bizKey]);
  useEffect(() => {
    if (!zoneReady) return;
    const from = heldZone.current;
    heldZone.current = zone;
    if (resetTimes.current) {
      resetTimes.current = false;
      bestApplied.current = false;
      // the reset and the apply read ONE clock: it is refreshed here, so the slots the best times hand out next are measured from the same now as the defaults handed out below
      nowRef.current = new Date();
      // ★ONE taken set across the original and every version (the way `toPageVersions` builds it): two versions never get the same best time. The other business's views are not read: the best
      // times of the new business arrive through the effect above.
      const taken = new Set<string>();
      const o0 = orig;
      const vs0 = versions;
      for (const t of [...(o0 ? [o0] : []), ...vs0]) if (isLocked(t.state)) taken.add(t.time);
      const redo = new Map<PageVersion, string>();
      [...(o0 ? [o0] : []), ...vs0].forEach((t, i) => {
        if (isLocked(t.state)) return;
        const time = defaultTime(i, nowRef.current, zone, null, taken);
        taken.add(time);
        redo.set(t, time);
      });
      setOrig((o) => (o && redo.has(o) ? { ...o, time: redo.get(o)!, timeTouched: false } : o));
      setVersions((vs) => vs.map((v) => (redo.has(v) ? { ...v, time: redo.get(v)!, timeTouched: false } : v)));
      return;
    }
    if (from === null || from === zone) return;
    // a scheduled or published version too: it keeps the instant it was committed at and is only shown on the new clock
    const move = (t: PageVersion): PageVersion => {
      const iso = wallToInstant(t.time, from);
      return iso ? { ...t, time: toWallInput(new Date(iso), zone) } : t;
    };
    setOrig((o) => (o ? move(o) : o));
    setVersions((vs) => vs.map(move));
  }, [zone, zoneReady, bizKey, bestFor, orig, versions]);
  const original: PageVersion | null = useMemo(() => (orig ? { ...orig, text } : null), [orig, text]);
  const all = useMemo(() => (original ? [original, ...versions] : versions), [original, versions]);
  const curHash = useMemo(() => originalHash(text), [text]);
  const stale = useMemo(() => versions.filter((v) => isStale(v, curHash)), [versions, curHash]);

  // ── channel fit, asked after the merchant pauses typing ──
  const [fitText, setFitText] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setFitText(text.trim()), FIT_PAUSE_MS);
    return () => clearTimeout(t);
  }, [text]);
  const origMedia = orig?.mediaUrls ?? [];
  const fitQuery = useQuery({
    queryKey: ["content-create-fit", bizKey, fitText, origMedia.join("|")],
    enabled: !!bizKey && fitText.length >= 20 && connected.length > 0,
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: () => recommendPlatforms({ type: "ad_hoc", title: fitText.slice(0, 80), text: fitText, hasMedia: origMedia.length > 0, ...(origMedia.length > 0 ? { mediaUrls: origMedia } : {}) }),
  });
  const rows = useMemo(() => fitRows(connected, fitQuery.data?.recommendations), [connected, fitQuery.data]);

  // ── what X would cost ──
  const xVersion = all.find((v) => v.platform === "x" && !isLocked(v.state));
  const xTexts = xVersion ? [xVersion.text.trim(), ...(xVersion.thread ?? []).map((t) => t.trim())].filter(Boolean) : [];
  const xQuote = useQuery({
    queryKey: ["content-create-x-quote", bizKey, xTexts],
    enabled: !!bizKey && xTexts.length > 0,
    staleTime: 60_000,
    retry: false,
    queryFn: () => xApi.quote(xTexts),
  });
  const xPeaks: number | null | undefined = !xVersion ? undefined : xQuote.isError ? null : xQuote.data ? xQuote.data.total : undefined;

  // ── editing ──
  const patchOrig = (patch: Partial<PageVersion>) => setOrig((o) => (o ? { ...o, ...patch } : o));
  const patchVersion = (platform: string, patch: Partial<PageVersion>) => setVersions((vs) => vs.map((v) => (v.platform === platform ? { ...v, ...patch } : v)));
  const setText = (t: string) => {
    setTextState(t);
    patchOrig({ dirty: true });
  };
  const setOriginalChannel = (c: ComposeChannel) => {
    // ★Only an unsent original, and never a channel that already has a version in this post (a channel is one version): the page greys those out, this is the same rule for any other caller
    const cur = live.current.orig;
    if (!cur || isLocked(cur.state) || cur.platform === c || live.current.versions.some((v) => v.platform === c)) return;
    const old = cur.platform;
    // ★A new channel is a fresh start (the api does the same on save: draft again, no failure reason, no calendar item): nothing the OLD channel's send left behind may speak for it
    sent.current.delete(old);
    pressKeys.current.delete(old);
    scheduleKeys.current.delete(old);
    nowKeys.current.delete(old);
    for (const [k, platforms] of unconfirmed.current) if (platforms.includes(old)) unconfirmed.current.delete(k);
    setOrig((o) => {
      if (!o || o.platform !== old) return o;
      return { ...o, platform: c, state: "draft", failReason: null, scheduledItemId: null, dirty: true };
    });
  };
  const setVersionText = (platform: string, t: string) => patchVersion(platform, { text: t, dirty: true });
  const setVersionThread = (platform: string, parts: string[]) => patchVersion(platform, { thread: parts, dirty: true });
  const setVersionTitle = (platform: string, title: string) => setVersions((vs) => vs.map((v) => (v.platform === platform && v.blog ? { ...v, blog: { ...v.blog, title }, dirty: true } : v)));
  const setVersionSettings = (platform: string, patch: ArticleSettings) =>
    setVersions((vs) => vs.map((v) => (v.platform === platform && v.blog ? { ...v, blog: { ...v.blog, publish: { ...v.blog.publish, ...patch } }, dirty: true } : v)));
  const setVersionMedia = (platform: string, urls: string[]) => {
    if (orig && platform === orig.platform) patchOrig({ mediaUrls: urls, dirty: true });
    else patchVersion(platform, { mediaUrls: urls, dirty: true });
  };
  const setTime = (platform: string, local: string) => {
    // ★a time the person set is TOUCHED: the best times never move it
    if (orig && platform === orig.platform) patchOrig({ time: local, timeTouched: true });
    else patchVersion(platform, { time: local, timeTouched: true, ...(live.current.versions.some((v) => v.platform === platform && isWpArticle(v)) ? { dirty: true } : {}) });
  };
  const linkedinReady = !!author;
  const linkedinFailed = identity.isError && !identity.data;
  /** The changed-site messages the merchant has opened, by draft, channel and site. */
  const [seenSites, setSeenSites] = useState<ReadonlySet<string>>(new Set<string>());
  const siteKey = (platform: string, connectionId: string) => `${batchRef.current}:${platform}:${connectionId}`;
  const seeSite = (platform: string) => {
    if (!wp.data) return;
    const key = siteKey(platform, wp.data.connectionId);
    setSeenSites((cur) => (cur.has(key) ? cur : new Set([...cur, key])));
  };
  /** The site's answer the article's tab last showed, by draft. */
  const shownSite = useRef(new Map<string, WpPublishOptions>());
  const showSite = (o: WpPublishOptions) => void shownSite.current.set(batchRef.current ?? "", o);
  /** The article as a save or a publish writes it: with a changed site the merchant has seen, the choice on screen replaces the other site's. */
  const asShown = (v: PageVersion): PageVersion => {
    const o = wp.data;
    if (v.platform !== "wordpress" || !v.blog || o?.state !== "ready" || !siteMoved(v.blog.publish, o.connectionId) || !seenSites.has(siteKey(v.platform, o.connectionId))) return v;
    return { ...v, blog: { ...v.blog, publish: adoptSite(v, o) } };
  };
  /** "When" on an article: a chosen date and time, or now. */
  const setWhen = (platform: string, chosen: boolean) => patchVersion(platform, { timeTouched: chosen, dirty: true });
  /**
   * ★Why a WordPress article cannot go out on ANY press: its site is not one that can be named (there are two and none is picked for it), or the
   * merchant's category or author cannot be matched to a site that is not read.
   */
  const siteProblem = (v: PageVersion): string | null => {
    // a site that is not connected publishes nothing from here; the article can still be sent to Needs your OK
    if (v.platform !== "wordpress" || !v.blog || !blogConnected.includes("wordpress")) return null;
    const code = wp.error instanceof ApiError ? wp.error.code : null;
    if (code === "AMBIGUOUS_CONNECTION") return TWO_SITES;
    // the api's own words: the site was not asked, so "could not be read" would be untrue
    if (code === "MAIN_BLOG_DISCONNECTED") return wp.error!.message;
    // ★held only while there is nothing on screen: a read in the background takes no button away, and a press made during it waits for it (`freshSite`)
    if (wp.isFetching && !wp.data) return SITE_READING;
    const o = wp.data;
    if (wp.isError) return o || hasSiteChoice(v.blog.publish) ? SITE_UNREAD : null;
    // ★no press gets past the changed-site message unseen: opening the article's tab shows it
    if (o && siteMoved(v.blog.publish, o.connectionId) && !seenSites.has(siteKey(v.platform, o.connectionId))) return o.state === "ready" ? `${movedHeading(siteNameOf(o))}. ${MOVED_TEXT}` : `${movedHeading(siteNameOf(o))}.`;
    return o || !hasSiteChoice(v.blog.publish) ? null : SITE_READING;
  };
  const problems = (v: PageVersion): string[] => {
    if (v.blog) return [...blogProblems(v), ...[siteProblem(v)].filter((x): x is string => x !== null)];
    const ch = asComposeChannel(v.platform);
    if (ch === "linkedin" && linkedinFailed) return ["We could not read your LinkedIn account, so we cannot say who it posts as. Try again, or reconnect it on Connected accounts."];
    return ch ? versionProblems(ch, v, linkedinReady) : [];
  };

  // ── saving ──
  /** Mirrors of the latest state, read by the async actions below (their closures are older than the keys pressed while they wait). */
  const live = useRef({ orig, versions, text });
  useEffect(() => {
    live.current = { orig, versions, text };
  });
  /** False once the session's page is left: late results then have nowhere to land. */
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const liveTextOf = (platform: string): LiveText => {
    if (!alive.current) return { kind: "left" };
    const { orig: o, versions: vs, text: t } = live.current;
    if (o && o.platform === platform) return isLocked(o.state) ? { kind: "locked" } : { kind: "text", text: t };
    const v = vs.find((x) => x.platform === platform);
    if (!v) return { kind: "gone" };
    return isLocked(v.state) ? { kind: "locked" } : { kind: "text", text: v.text };
  };
  const [rewriting, setRewriting] = useState<string[]>([]);
  const markRewriting = (platform: string, on: boolean) => setRewriting((p) => (on ? [...p.filter((x) => x !== platform), platform] : p.filter((x) => x !== platform)));
  const batchRef = useRef<string | null>(null);
  /** The time the draft was last written, as the api last said: every save is made against it. */
  const loadedAt = useRef<string | null>(null);
  const unconfirmed = useRef(new Map<string, string[]>());
  /** The unanswered commit with a WordPress article, by draft (`WpLost`). The page's copy stands when storage cannot. */
  const wpLost = useRef(new Map<string, WpLost | null>());
  const lostOf = (batch: string): WpLost | null => (wpLost.current.has(batch) ? wpLost.current.get(batch)! : readLost(batch));
  const setLost = (batch: string, lost: WpLost | null) => {
    wpLost.current.set(batch, lost);
    writeLost(batch, lost);
  };
  /** Channels of an unanswered request the merchant has now been told about. ★Only those are let go: a request that still names the article is kept. */
  const release = (batch: string, named: readonly string[]) => {
    // a later "Publish" of one version repeats only what is still unanswered
    for (const [k, platforms] of unconfirmed.current) {
      const left = platforms.filter((p) => !named.includes(p));
      if (left.length > 0) unconfirmed.current.set(k, left);
      else unconfirmed.current.delete(k);
    }
    const lost = lostOf(batch);
    if (!lost) return;
    const rest = lost.platforms.filter((p) => !named.includes(p));
    setLost(batch, rest.includes("wordpress") ? { ...lost, platforms: rest } : null);
    if (!rest.includes("wordpress")) toldSent.current.set(batch, "sent");
  };
  /** What the merchant has been told about this draft's article already being on the calendar, so one warning is one hold. */
  const toldSent = useRef(new Map<string, "sent" | "unread">());
  /**
   * ★Before an article is committed with no record of its own here, the calendar is asked (`wordpressSent`). Why it is held this once, or null to send it. `told` is called
   * only when the merchant can see the reason: a press whose page was left has warned nobody.
   */
  const sentBefore = async (batch: string, v: PageVersion, goneItem?: string): Promise<{ why: string; told: () => void } | null> => {
    const before = toldSent.current.get(batch);
    if (before === "sent") return null;
    const found = await wordpressSent(batch, goneItem ?? (v.state === "failed" ? v.scheduledItemId : null));
    // a second failed read sends: the merchant was told to look
    if (found === "none" || (found === "unread" && before === "unread")) return null;
    return { why: found === "found" ? NOT_CONFIRMED : ENTRY_UNREAD, told: () => void toldSent.current.set(batch, found === "found" ? "sent" : "unread") };
  };
  /** Keys already sent from this page: the same one again is a repeat, whatever this press knows about it. */
  const sentKeys = useRef(new Set<string>());
  /** What this press held back, to be said beside what it did. */
  const pressNotes = useRef<Array<{ platform: string; why: string }>>([]);
  const pendingWritten = useRef<string[]>([]);
  const loadingRef = useRef(false);
  const loadErrorRef = useRef(false);
  /** A held draft whose read has not been taken in yet needs a render of its own when it is taken (adopt and open are refs, the page shows "loading" from a render). */
  const [, bump] = useReducer((n: number) => n + 1, 0);
  /**
   * ★2026-12-23 tester report, Table Story dev: Repurpose refused with "This draft has not finished loading". A draft taken by "Continue" or opened from the Drafts list is HELD (its id is the batch
   * every action uses) before its read is taken in, and `loadingRef` only followed the address query, so for a moment the page was interactive with a held id and no loaded time.
   * ★THIS is the line that holds every action until the draft is read: held and not yet loaded means wait. The page shows its loading state meanwhile (or the load error with Retry when the read failed).
   */
  const heldUnloaded = () => !!batchRef.current && !loadedAt.current;
  function stillLoading(): boolean {
    if (!loadingRef.current && !heldUnloaded()) return false;
    // the load error with Retry is on screen and says it: no second notice
    if (loadErrorRef.current) return true;
    toast.info("This draft is still loading. Try again in a moment.");
    return true;
  }
  const setBatch = (id: string | null) => {
    batchRef.current = id;
    setBatchId(id);
  };

  /** An article's chosen date and time, as the draft keeps it; null = none chosen ("Now"). */
  const plannedOf = (v: PageVersion): string | null => (v.timeTouched ? timeToUtc(v.time, zoneRef.current) : null);

  /** Save the original and every unlocked version. Returns false (and says why) when it did not save: nothing is sent after a failed save. Only what was saved is marked saved: a key typed meanwhile stays unsaved. */
  async function persist(extra: { keep?: Record<string, string>; /** A save or publish the merchant asked for. */ chosen?: boolean } = {}): Promise<boolean> {
    const id = batchRef.current;
    const o = live.current.orig;
    if (!id || !o) return true;
    const sentText = live.current.text;
    // ★An empty original is never saved (and nothing is sent after it): the api would refuse it, and a draft with no post is not a draft.
    if (!sentText.trim()) {
      toast.error("Write the post first. Nothing was sent.");
      return false;
    }
    const held = live.current.versions.filter((v) => !isLocked(v.state));
    const sentVersions = extra.chosen ? held.map(asShown) : held;
    if (!loadedAt.current) {
      toast.error("This draft is still loading. Try again in a moment. Nothing was saved.");
      return false;
    }
    const body = {
      updatedAt: loadedAt.current,
      originalText: sentText.trim(),
      originalHash: originalHash(sentText),
      originalMediaUrls: o.mediaUrls,
      originalChannel: o.platform,
      versions: sentVersions.map<VersionEditDto>((v) => ({
        platform: v.platform,
        text: v.text,
        ...(v.thread && v.thread.some((t) => t.trim()) ? { thread: v.thread } : {}),
        mediaUrls: v.mediaUrls,
        ...(v.blog ? { title: v.blog.title } : {}),
        // ★the api refuses these two for every channel but WordPress
        ...(isWpArticle(v) ? { ...(v.blog!.publish ? { publish: v.blog!.publish } : {}), plannedAt: plannedOf(v) } : {}),
        ...(extra.keep?.[v.platform] ? { writtenFromHash: extra.keep[v.platform] } : {}),
      })),
    };
    try {
      const r = await contentCreate.save(id, body);
      if (batchRef.current !== id) return false;
      loadedAt.current = r.updatedAt;
      // a saved draft changes the list (its first line, its time, its count) and "continue your draft"
      invalidateCreateLists(qc);
      const same = (a: string[] | null, b: string[] | null) => JSON.stringify(a) === JSON.stringify(b);
      setOrig((cur) => (cur && cur.mediaUrls.join() === o.mediaUrls.join() && live.current.text === sentText ? { ...cur, dirty: false, savedText: sentText } : cur));
      setVersions((vs) =>
        vs.map((v) => {
          const sv = sentVersions.find((x) => x.platform === v.platform);
          const unchanged = !!sv && sv.text === v.text && same(sv.thread, v.thread) && sv.mediaUrls.join() === v.mediaUrls.join()
            && (!isWpArticle(v) || (JSON.stringify(sv.blog?.publish) === JSON.stringify(v.blog!.publish) && sv.blog?.title === v.blog!.title && sv.time === v.time && !!sv.timeTouched === !!v.timeTouched));
          // a changed site's choice that was just written is now the page's too (unless it was edited meanwhile)
          const was = held.find((x) => x.platform === v.platform);
          if (sv && was && sv !== was && v.blog && sv.blog && JSON.stringify(v.blog.publish) === JSON.stringify(was.blog?.publish)) v = { ...v, blog: { ...v.blog, publish: sv.blog.publish } };
          // what the draft holds now is what was sent, whatever has been typed since
          const blog = isWpArticle(v) && sv?.blog ? { ...v.blog!, saved: { text: sv.text, title: sv.blog.title, publish: sv.blog.publish, mediaUrls: sv.mediaUrls, time: sv.timeTouched ? sv.time : null } } : v.blog;
          return {
            ...v,
            blog,
            ...(unchanged ? { dirty: false, savedText: v.text } : {}),
            edited: v.edited || r.edited.includes(v.platform),
            writtenFromHash: extra.keep?.[v.platform] ?? v.writtenFromHash,
          };
        }),
      );
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.code === "CHANGED") {
        // ★ANOTHER WINDOW WROTE THIS DRAFT: nothing was saved and nothing is sent. The page reads the draft again (keeping what is typed here) and says so.
        await reloadQuietly(id);
        if (batchRef.current !== id) return false;
        setNotice({ tone: "warn", bold: "This draft changed in another window.", rest: "We loaded the newest version and kept what you typed here. Look it over, then press again. Nothing was saved or sent." });
        return false;
      }
      toast.error(`${say(e, "Couldn't save the draft")}. Your text is still here.`);
      return false;
    }
  }

  /** A mark was written on the draft: the page reads it again once (below), so its time is the time of what it has read. */
  const recorded = useRef(false);
  async function syncRecorded() {
    const id = batchRef.current;
    if (!recorded.current || !id) return;
    recorded.current = false;
    await reloadQuietly(id);
  }

  /** Read the draft again after the api said it changed, keeping the words typed here. A failed read leaves the page as it was. */
  async function reloadQuietly(id: string) {
    try {
      await refetchBatch(id, new Set());
    } catch {
      // the notice says the draft changed; the next press reads it again
    }
  }

  const adoptBatch = (id: string, address = true) => {
    setLeft(null);
    setMadeHere(id);
    setBatch(id);
    // `address: false`: the caller (Save draft and open) is about to move the address itself, once
    if (address) onBatch(id);
  };

  /**
   * The draft this press belongs to, made when there is none: scheduling or publishing the original (or saving a draft) needs a batch to point at, and a press writes INTO it. Free: nothing
   * is written by a model. Null (and the reason shown) when it could not be made; nothing is sent after that.
   */
  async function ensureBatch(address = true): Promise<string | null> {
    if (batchRef.current) return batchRef.current;
    // The create answer always carries the inserted time (the api inserts `updatedAt: now`), so a made draft is never held without one; a null time only comes from a GET on a legacy row (mongodb mig 8230 repairs those).
    const o = live.current.orig;
    const t = live.current.text;
    if (!o || !t.trim()) return null;
    const ep = epoch.current;
    try {
      const r = await contentCreate.create({ originalChannel: o.platform, originalText: t.trim(), originalHash: originalHash(t), ...(o.mediaUrls.length > 0 ? { originalMediaUrls: o.mediaUrls } : {}), ...(ideaId ? { ideaId } : {}) });
      // the page was left while the draft was being made (a business switch): the draft belongs to where it was made, and is not taken in here
      if (epoch.current !== ep) return null;
      // ★ONE OPEN DRAFT PER IDEA: another press (another tab, a double click) made it first. What was typed here is NEVER thrown away and never written into that draft: it is saved as its own draft with no idea,
      // and the press the merchant made carries on with it (save, publish, schedule, repurpose).
      if (r.existing) {
        const own = await contentCreate.create({ originalChannel: o.platform, originalText: t.trim(), originalHash: originalHash(t), ...(o.mediaUrls.length > 0 ? { originalMediaUrls: o.mediaUrls } : {}), ...(ideaId ? { ideaId, separate: true as const } : {}) });
        if (epoch.current !== ep) return null;
        toast.info("This idea already had a draft, so your words were saved as a separate draft.");
        loadedAt.current = own.updatedAt;
        adoptBatch(own.id, address);
        invalidateCreateLists(qc);
        return own.id;
      }
      loadedAt.current = r.updatedAt;
      adoptBatch(r.id, address);
      invalidateCreateLists(qc);
      return r.id;
    } catch (e) {
      // ★"<Name> is writing this idea." (409): the idea's draft is someone else's, so the sentence is the whole answer (nothing was made; the text here is untouched)
      if (e instanceof ApiError && e.status === 409) toast.error(e.message);
      else toast.error(`${say(e, "Couldn't start the draft")}. Your text is still here.`);
      return null;
    }
  }

  /**
   * Take the server's batch into the page. ★Only what the press changed is replaced: a version typed in since the save keeps the merchant's words (the write only replaced the channels it wrote),
   * and so does the original. The read also seeds the batch query's cache, so the page's own address change does not read it again.
   */
  async function refetchBatch(id: string, replace: Set<string>) {
    // ★only the draft ON SCREEN is read or taken in: after the page was left (a business switch) a read could only be refused, and its answer must never fill the page that replaced it
    if (batchRef.current !== id) return null;
    const dto = await contentCreate.get(id);
    if (batchRef.current !== id) return null;
    qc.setQueryData(["content-create-batch", batchBiz, id], dto);
    if (!dto.create) return dto;
    loadedAt.current = dto.create.updatedAt;
    const mapped = toPageVersions(dto.create.versions, nowRef.current, [...(live.current.orig ? [live.current.orig] : []), ...live.current.versions], zoneRef.current, bestFor);
    const serverOrig = mapped.find((v) => v.original) ?? null;
    setVersions((cur) =>
      mapped
        .filter((v) => !v.original)
        .map((sv) => {
          const mine = cur.find((c) => c.platform === sv.platform);
          if (!mine || replace.has(sv.platform) || !mine.dirty) return sv;
          if (isWpArticle(sv) && mine.blog) return mergeArticle(mine, sv);
          return { ...sv, text: mine.text, thread: mine.thread, mediaUrls: mine.mediaUrls, dirty: true };
        }),
    );
    if (serverOrig) {
      const originalDirty = !!live.current.orig?.dirty;
      setOrig((cur) => (cur?.dirty ? { ...serverOrig, mediaUrls: cur.mediaUrls, dirty: true } : serverOrig));
      if (!originalDirty) setTextState(serverOrig.text);
    }
    setBatch(dto.id);
    return dto;
  }

  async function saveDraft(opts?: { address?: boolean }): Promise<boolean> {
    if (viewerNote || busyRef.current || !text.trim()) return false;
    busyRef.current = true;
    setBusy("saving");
    try {
      const id = await ensureBatch(opts?.address !== false);
      if (!id) return false;
      if (await persist({ chosen: true })) {
        toast.success(`Draft saved with ${live.current.versions.length + 1} version${live.current.versions.length === 0 ? "" : "s"}.`);
        return true;
      }
      return false;
    } finally {
      busyRef.current = false;
      setBusy("idle");
    }
  }

  async function keep(platform: string) {
    const v = live.current.versions.find((x) => x.platform === platform);
    if (!v) return;
    patchVersion(platform, { writtenFromHash: originalHash(live.current.text) });
    if (batchRef.current) await persist({ keep: { [platform]: originalHash(live.current.text) } });
  }

  // ── Repurpose ──
  /** Write for these channels. Returns the channels now written (empty when nothing was), so the page can open the first new tab. */
  async function write(platforms: string[], tokens: RepurposeQuoteTokens, how: "add" | "again" | "update"): Promise<string[]> {
    if (viewerNote || busyRef.current || stillLoading() || !orig || !text.trim() || platforms.length === 0) return [];
    busyRef.current = true;
    setBusy("writing");
    setNotice(null);
    const ep = epoch.current;
    try {
      // the words on the server are the words the writers see: the draft is made (or saved) first, so an edit is not lost to the write
      const id = await ensureBatch();
      if (!id || !(await persist())) return [];
      const sentText = live.current.text.trim();
      const res = await repurpose(
        {
          source: { type: "ad_hoc", title: postTitle(sentText) ?? "Post", text: sentText, hasMedia: orig.mediaUrls.length > 0, ...(orig.mediaUrls.length > 0 ? { mediaUrls: orig.mediaUrls } : {}) },
          platforms,
          // the fit row is for the first press only: it is one answer to one question, and a second press would be short-circuited by it
          ...(how === "add" && fitQuery.data?.platformFitId && live.current.versions.length === 0 ? { platformFitId: fitQuery.data.platformFitId } : {}),
          create: { batchId: id, originalText: sentText, originalHash: originalHash(sentText) },
        },
        tokens,
      );
      // an article is written into the same draft as a version, so it is "written" too
      const written = [...new Set([...res.adaptations.map((a) => a.platform), ...(res.blogDrafts ?? []).map((b) => b.channel)])];
      for (const f of res.failedPlatforms) toast.error(`${versionName(f.platform)} could not be written. You were not charged for it.`);
      if (written.length === 0) {
        if (res.failedPlatforms.length === 0) toast.info("Nothing was written. You were not charged.");
        return [];
      }
      // ★FROM HERE THE VERSIONS ARE WRITTEN AND CHARGED. A read that fails now must never say "you were not charged": it says what happened and offers to read them again.
      pendingWritten.current = written;
      try {
        await refetchBatch(id, new Set(written));
        pendingWritten.current = [];
      } catch {
        if (epoch.current !== ep) return written;
        setNotice({ tone: "warn", bold: `The ${written.length === 1 ? "version was" : "versions were"} written and charged.`, rest: "We could not load them just now. Your draft is safe.", reload: true });
        return written;
      }
      // the draft was left while it was written (a business switch): the versions are written and charged on THAT draft, and nothing is said on this page
      if (epoch.current !== ep) return written;
      invalidateCreateLists(qc);
      toast.success(how === "add" ? `${written.length} version${written.length === 1 ? "" : "s"} written` : how === "again" ? `${versionName(written[0]!)} written again` : `${versionName(written[0]!)} updated from the original`);
      return written;
    } catch (e) {
      toast.error(`${say(e, "Couldn't write the versions")}. ${e instanceof ApiError && e.code === "QUOTE_NOT_HONOURED" ? "The price changed: look at it again. " : ""}You were not charged.`);
      if (e instanceof ApiError && e.code === "QUOTE_NOT_HONOURED") void qc.resetQueries({ queryKey: ["repurpose-quote"] });
      return [];
    } finally {
      busyRef.current = false;
      setBusy("idle");
    }
  }

  /** Read the versions a press wrote (and charged) when the first read after it failed. */
  async function reload() {
    const id = batchRef.current;
    if (!id) return;
    try {
      await refetchBatch(id, new Set(pendingWritten.current));
      pendingWritten.current = [];
      setNotice(null);
      invalidateCreateLists(qc);
    } catch {
      setNotice({ tone: "warn", bold: "The draft could not be loaded.", rest: "Your versions are written and charged, and safe. Try again.", reload: true });
    }
  }

  async function remove(platform: string) {
    const id = batchRef.current;
    if (!id || viewerNote || busyRef.current || stillLoading()) return;
    busyRef.current = true;
    setBusy("saving");
    try {
      await contentCreate.remove(id, platform);
      if (batchRef.current !== id) return;
      setVersions((vs) => vs.filter((v) => v.platform !== platform));
      toast.success(`${versionName(platform)} version removed. The others are unchanged.`);
      // the draft is READ again (what is typed here is kept): the page's time is the time of what it has read, never a guess
      await reloadQuietly(id);
    } catch (e) {
      toast.error(`${say(e, "Couldn't remove it")}.`);
    } finally {
      busyRef.current = false;
      setBusy("idle");
    }
  }

  /** A blog article whose site is not connected: it leaves the draft and waits in Needs your OK, as an article always did. */
  async function sendForApproval(platform: string) {
    const id = batchRef.current;
    if (!id || viewerNote || busyRef.current || stillLoading()) return;
    busyRef.current = true;
    setBusy("saving");
    try {
      if (!(await persist({ chosen: true }))) return;
      await contentCreate.sendForApproval(id, platform);
      if (batchRef.current !== id) return;
      setVersions((vs) => vs.filter((v) => v.platform !== platform));
      toast.success(`The ${versionName(platform)} article is waiting in Needs your OK.`);
      await reloadQuietly(id);
    } catch (e) {
      toast.error(`${say(e, "Couldn't send it for approval")}.`);
    } finally {
      busyRef.current = false;
      setBusy("idle");
    }
  }

  // ── Schedule ──
  const keeperFor = (map: typeof scheduleKeys, k: string) => {
    let v = map.current.get(k);
    if (!v) map.current.set(k, (v = createKeyKeeper()));
    return v;
  };
  /** The versions a press acts on: the ones the merchant confirmed (`only`), still to go out, and for the original only when it has words. */
  const targetsOf = (only?: string[]) => schedulable(live.current.orig ? [{ ...live.current.orig, text: live.current.text }, ...live.current.versions] : live.current.versions).filter((v) => (!only || only.includes(v.platform)) && (!v.original || v.text.trim() !== ""));
  /** The scheduler's own record of where a post came from: this draft. Recording a version's state later needs the item's plan to name it. */
  const sourceFor = (v: PageVersion, id: string): CommitPlanRequest["source"] => ({ sourceType: "social_post", sourceRef: id, sourceTextHash: sourceTextHash(`${v.platform}|${v.text}|${(v.thread ?? []).join("|")}|${v.mediaUrls.join(",")}`) });

  /**
   * ★A send that is still open goes out through ITS OWN calendar entry, to the site that entry names, and may already have gone. The entry is read first and decides:
   * send it as it is, drop it (cancelled, skipped or failed: what follows is a new post), say it was published, or hold it with why.
   */
  async function openArticleSend(v: PageVersion, itemId: string): Promise<{ then: "send" } | { then: "drop" } | { then: "hold"; why: string } | { then: "published"; why: string }> {
    if (v.platform !== "wordpress" || !v.blog) return { then: "send" };
    // the site it would go to now is not known: nothing is sent to the old one meanwhile
    if (!wp.data) return { then: "hold", why: wp.isError ? SITE_UNREAD : SITE_READING };
    let item;
    try {
      item = (await scheduler.getItem(itemId)).item;
    } catch {
      return { then: "hold", why: ENTRY_UNREAD };
    }
    if (item.status === "cancelled" || item.status === "skipped" || item.status === "failed") return { then: "drop" };
    if (!item.connectionId || item.connectionId === wp.data.connectionId) return { then: "send" };
    const old = await addressOf(item.connectionId);
    if (item.status === "published") return { then: "published", why: publishedElsewhere(old) };
    const going = item.status === "in_flight" || item.status === "ready" || item.status === "awaiting_retry" || item.attemptsCount > 0;
    return { then: "hold", why: going ? mayBeGoing(old) : stillScheduled(old, hostOf(wp.data.siteUrl)) };
  }
  const addressOf = async (connectionId: string): Promise<string> => {
    try {
      return hostOf((await contentCreate.wordpressOptions(connectionId)).siteUrl) || "your other site";
    } catch {
      return "your other site";
    }
  };
  /** The open send of one article, settled before anything is sent: true = send it, "new" = it is gone and the article is a new post, false = nothing more to do. */
  async function settleOpenArticle(v: PageVersion, ep: number): Promise<boolean | "new"> {
    const held = sent.current.get(v.platform)!;
    const found = await openArticleSend(v, held.entry.itemId);
    if (epoch.current !== ep) return false;
    if (found.then === "send") return true;
    pressKeys.current.delete(v.platform);
    if (found.then === "hold") {
      pressNotes.current.push({ platform: v.platform, why: found.why });
      return false;
    }
    sent.current.delete(v.platform);
    if (batchRef.current) writeSent(batchRef.current, sent.current);
    if (found.then === "drop") return "new";
    pressNotes.current.push({ platform: v.platform, why: found.why });
    await recordFor(v, "published", held.entry.itemId, undefined, undefined, ep);
    await syncRecorded();
    return false;
  }

  /** Record what the scheduler item says about a version, on the batch and on the page. */
  async function recordFor(v: PageVersion, state: "scheduled" | "published" | "failed", itemId: string, reason?: string, when?: string, ep = epoch.current) {
    // the draft this press belonged to was left: its mark is not put on the page that replaced it
    if (epoch.current !== ep) return;
    const patch: Partial<PageVersion> = { state, scheduledItemId: itemId, failReason: state === "failed" ? (reason ?? null) : null, ...(when ? { scheduledAt: when } : {}) };
    if (v.original) patchOrig(patch);
    else patchVersion(v.platform, patch);
    const id = batchRef.current;
    if (!id) return;
    const happened = state === "scheduled" ? "was scheduled" : state === "published" ? "went out" : "did not go out";
    try {
      await contentCreate.record(id, v.platform, { state, itemId, ...(reason ? { reason } : {}) });
      recorded.current = true;
    } catch {
      toast.error(`${versionName(v.platform)} ${happened}, but its mark on this draft could not be saved. Reload the page to see it.`);
    }
  }

  /**
   * ★NOTHING GOES THAT THE ARTICLE'S TAB DID NOT SHOW. A press made while the site is being read again waits for that read, and what would be sent is compared with what the tab last showed
   * (`shown`, taken at the press): the site may have changed while the merchant was on another tab. `changed`: not sent on this press.
   */
  async function freshSite(targets: PageVersion[], shown: WpPublishOptions | undefined): Promise<{ site: WpPublishOptions | undefined; changed: string | null }> {
    const art = targets.find(isWpArticle);
    let site = wp.data;
    if (!art || !site) return { site, changed: null };
    const seen = shown ?? site;
    if (wp.isFetching) {
      const read = await wp.refetch({ cancelRefetch: false });
      if (read.isError || !read.data) return { site, changed: SITE_UNREAD };
      site = read.data;
    }
    return { site, changed: JSON.stringify(blogChannelEntry(art, seen)) === JSON.stringify(blogChannelEntry(art, site)) ? null : SITE_CHANGED };
  }
  /** Why an article that cannot be repeated is held: by name when the site has changed since. */
  const lostWhy = async (lost: WpLost, site: string | undefined): Promise<string> => {
    const there = siteNamedIn(lost.body);
    return there && site && there !== site ? mayBeGoing(await addressOf(there)) : NOT_CONFIRMED;
  };
  const sameSite = (lost: WpLost, site: string | undefined) => !siteNamedIn(lost.body) || !site || siteNamedIn(lost.body) === site;

  async function schedule(only?: string[]) {
    if (viewerNote || busyRef.current || stillLoading()) return;
    if (targetsOf(only).length === 0) return;
    busyRef.current = true;
    setBusy("scheduling");
    setNotice(null);
    const ep = epoch.current;
    const shown = shownSite.current.get(batchRef.current ?? "");
    try {
      const id = await ensureBatch();
      if (!id || !(await persist({ chosen: true }))) return;
      const targets = targetsOf(only);
      const done: string[] = [];
      /** A repeat that found its post already out. */
      const out: string[] = [];
      const failed: Array<{ name: string; why: string }> = [];
      const fresh = await freshSite(targets, shown);
      if (epoch.current !== ep) return;
      const lost = lostOf(id);
      const letGo: string[] = [];
      const warned: Array<() => void> = [];
      let unsure = false;
      await Promise.all(
        targets.map(async (v) => {
          const ch = asComposeChannel(v.platform);
          const name = versionName(v.platform);
          const when = timeToUtc(v.time, zoneRef.current);
          const lostWords = isWpArticle(v) ? "We could not confirm it was scheduled. Check it in Calendar before you publish it again" : "We could not confirm it was scheduled. Press Schedule again: it will not make a second post";
          /** Send the request (an article's is kept while it has no reply). An answer: it was a repeat and the post it made before (this item) is cancelled, skipped or failed, so nothing is scheduled by it. */
          const send = async (body: CommitPlanRequest, key: string, ok: () => void, held = false): Promise<{ gone: string } | void> => {
            const repeat = held || sentKeys.current.has(key);
            sentKeys.current.add(key);
            if (isWpArticle(v) && !held) setLost(id, { action: "schedule", intent: wpIntent(v, body.canonicalScheduledAtUtc), platforms: [v.platform], key, body, fingerprint: "" });
            try {
              const plan = await scheduler.commitPlan(body, { idempotencyKey: key });
              ok();
              const itemId = plan.scheduledItemIds[0];
              if (!itemId) return void failed.push({ name, why: "The calendar did not return the post. Check the calendar before you try again." });
              let state: "scheduled" | "published" = "scheduled";
              // ★the api answers a repeat with the FIRST post whatever happened to it since: its item is read before anything is claimed
              if (repeat && isWpArticle(v)) {
                let status;
                try {
                  status = (await within(scheduler.getItem(itemId), SENT_LIMIT_MS)).item.status;
                } catch {
                  unsure = true;
                  return void failed.push({ name, why: lostWords });
                }
                if (status === "cancelled" || status === "skipped" || status === "failed") return { gone: itemId };
                if (status === "published") state = "published";
              }
              await recordFor(v, state, itemId, undefined, body.canonicalScheduledAtUtc, ep);
              if (isWpArticle(v)) {
                setLost(id, null);
                toldSent.current.delete(id);
              }
              (state === "published" ? out : done).push(name);
            } catch (e) {
              // ★a first send clearly refused made nothing, so its key is as if never sent. A repeat's stays: the reply before it was lost
              if (isRefusal(e) && !repeat) sentKeys.current.delete(key);
              // Only an answer from the api (a 4xx) proves nothing was scheduled. After a network error it may have been; the same key makes a second press safe.
              const refused = isRefusal(e) && !(repeat && beforeLookup(e));
              if (isWpArticle(v) && refused) setLost(id, null);
              if (isWpArticle(v) && !refused) unsure = true;
              const why = !isRefusal(e) ? lostWords : !isWpArticle(v) || refused ? say(e, "It was not accepted") : `${say(e, "It was not accepted")}. ${NOT_CONFIRMED.replace(/\.$/, "")}`;
              failed.push({ name, why });
            }
          };
          /** A repeat found its post gone: the old request is dropped, with any warning given about it, and a new one is sent below under a new key. */
          let goneItem: string | undefined;
          const drop = (gone: { gone: string }) => {
            goneItem = gone.gone;
            setLost(id, null);
            scheduleKeys.current.delete(v.platform);
            toldSent.current.delete(id);
          };
          /** The calendar is looked at before every new send of an article: another tab or device may have sent it since. */
          const onCalendar = async (): Promise<boolean> => {
            const already = isWpArticle(v) ? await sentBefore(id, v, goneItem) : null;
            if (!already) return false;
            warned.push(already.told);
            failed.push({ name, why: already.why.replace(/\.$/, "") });
            return true;
          };
          if (lost?.platforms.includes(v.platform)) {
            if (isWpArticle(v) && lost.action === "schedule" && lost.intent === wpIntent(v, when) && sameSite(lost, fresh.site?.connectionId)) {
              // ★never sent after its time: the api takes a time a few minutes past and would publish at once
              const passed = timeProblem(v.time, new Date(), zoneRef.current);
              if (passed) {
                letGo.push(v.platform);
                return void failed.push({ name, why: `That time has passed. ${NOT_CONFIRMED.replace(/\.$/, "")}` });
              }
              const gone = await send(lost.body, lost.key, () => {}, true);
              if (!gone || epoch.current !== ep) return;
              drop(gone);
            } else {
              letGo.push(v.platform);
              return void failed.push({ name, why: (await lostWhy(lost, v.platform === "wordpress" ? fresh.site?.connectionId : undefined)).replace(/\.$/, "") });
            }
          }
          if (isWpArticle(v) && fresh.changed) return void failed.push({ name, why: fresh.changed.replace(/\.$/, "") });
          const wrong = v.blog ? (problems(v)[0] ?? timeProblem(v.time, new Date(), zoneRef.current)) : ch ? (problems(v)[0] ?? timeProblem(v.time, new Date(), zoneRef.current)) : "That channel cannot be sent from here.";
          if ((!ch && !v.blog) || !when || wrong) return void failed.push({ name, why: wrong ?? "Pick a date and time." });
          if ((await onCalendar()) || epoch.current !== ep) return;
          // an article goes through the site's own publisher with its title and body; every post through its channel's entry
          const channels = v.blog ? blogChannelEntry(v, wp.data) : versionChannel(ch!, v, author);
          const body: CommitPlanRequest = { title: postTitle(v.text), source: sourceFor(v, id), channels, staggerStrategy: "synchronized", canonicalScheduledAtUtc: when, timezone: zoneRef.current };
          const keeper = keeperFor(scheduleKeys, v.platform);
          const gone = await send(body, keeper.keyFor(body), () => keeper.clear());
          if (!gone || epoch.current !== ep) return;
          // the same words under a key sent before found a post that is gone: once more, under a new one
          drop(gone);
          keeper.clear();
          if ((await onCalendar()) || epoch.current !== ep) return;
          await send(body, keeperFor(scheduleKeys, v.platform).keyFor(body), () => scheduleKeys.current.delete(v.platform));
        }),
      );
      void qc.invalidateQueries({ queryKey: ["scheduler:items"] });
      invalidateCreateLists(qc);
      if (epoch.current !== ep) return;
      await syncRecorded();
      // ★held once: the next press is the merchant's own, and only now that this one can be read (a page left meanwhile was told nothing)
      if (epoch.current === ep) {
        if (letGo.length > 0) release(id, letGo);
        warned.forEach((told) => told());
      }
      // a post already out is said in the words for a published one, never "scheduled"
      const published = resultLine(out, []);
      if (failed.length === 0) {
        if (done.length > 0) toast.success(`${done.length} version${done.length === 1 ? "" : "s"} scheduled. They are on your calendar.`);
        if (published) toast.success(`${published.bold} ${published.rest}`);
      } else {
        setNotice({ tone: "warn", bold: [done.length > 0 ? `Scheduled ${done.join(" and ")}.` : "", published?.bold ?? ""].filter(Boolean).join(" ") || (unsure ? "Not confirmed." : "Nothing was scheduled."), rest: `${failed.map((f) => `${f.name}: ${f.why}`).join(". ")}. Your text is still here.` });
      }
    } finally {
      busyRef.current = false;
      setBusy("idle");
    }
  }

  // ── Publish now ──
  /** The channels the line above the tabs is about: this press's, plus any one sent again since. */
  const pressKeys = useRef(new Set<string>());

  /**
   * One plan for this press (this minute), each version sent on its own; what each said is recorded on the version. `again` is a retry of one version: it joins the line already showing
   * instead of replacing it. Returns whether a plan was committed (a refusal shows its own words and changes nothing: a failed version stays failed).
   */
  async function publish(only?: string[], again = false): Promise<boolean> {
    if (viewerNote || busyRef.current || stillLoading()) return false;
    if (targetsOf(only).length === 0) return false;
    busyRef.current = true;
    setBusy("publishing");
    if (!again) setNotice(null);
    pollTries.current = 0;
    pressNotes.current = [];
    const ep = epoch.current;
    /** What a hold of this press lets go of, done when its reason is on screen (never before: a page left meanwhile was told nothing). */
    const onShown: Array<() => void> = [];
    const noticeSet = () => onShown.splice(0).forEach((done) => done());
    const shown = shownSite.current.get(batchRef.current ?? "");
    try {
      const id = await ensureBatch();
      if (!id || !(await persist({ chosen: true }))) return false;
      const all = targetsOf(only);
      // ★A VERSION WITH AN OPEN SENT ENTRY (never confirmed sent, or waiting) is sent again through ITS OWN plan, never committed as a new post beside it
      const open = all.filter((v) => ["unsent", "waiting"].includes(sent.current.get(v.platform)?.entry.state ?? ""));
      const gone: PageVersion[] = [];
      for (const v of open) {
        if (isWpArticle(v)) {
          // the same holds as a first send
          const why = problems(v)[0];
          if (why) {
            pressKeys.current.delete(v.platform);
            pressNotes.current.push({ platform: v.platform, why });
            continue;
          }
          const next = await settleOpenArticle(v, ep);
          if (next === "new") gone.push(v);
          if (next !== true) continue;
        }
        const held = sent.current.get(v.platform)!;
        try {
          const entry = await sendNow(held.planId, held.entry);
          pressKeys.current.add(v.platform);
          await settleEntries([v], held.planId, [entry], ep);
        } catch (e) {
          if (epoch.current === ep) setNotice({ tone: "warn", bold: `${versionName(v.platform)} did not go out.`, rest: `${say(e, "The calendar did not accept it")}. Nothing was posted there.`, retry: [v.platform] });
        }
      }
      if (open.some(isWpArticle) && epoch.current !== ep) return false;
      const targets = all.filter((v) => !open.includes(v) || gone.includes(v));
      if (targets.length === 0) {
        if (pressNotes.current.length > 0) describeNow();
        return open.length > 0;
      }
      const fresh = await freshSite(targets, shown);
      if (epoch.current !== ep) return false;
      const channels: CommitPlanRequest["channels"] = [];
      for (const v of targets) {
        const ch = asComposeChannel(v.platform);
        if (v.blog) {
          if (problems(v).length > 0) continue;
          channels.push(...blogChannelEntry(v, wp.data));
          continue;
        }
        if (!ch || problems(v).length > 0) continue;
        channels.push(...versionChannel(ch, v, author));
      }
      // ★an unanswered commit with a WordPress article is sent again exactly as it was, or its channels are held once (`WpLost`)
      let lost = lostOf(id);
      let going = targets;
      if (lost && targets.some((v) => lost!.platforms.includes(v.platform))) {
        const art = targets.find(isWpArticle);
        const exact =
          lost.action === "now" && !!art && lost.intent === wpIntent(art, null) && sameSite(lost, fresh.site?.connectionId) &&
          [...lost.platforms].sort().join() === targets.map((v) => v.platform).sort().join() && otherChannels(lost.body.channels) === otherChannels(channels);
        if (!exact) {
          const held = lost.platforms;
          for (const v of targets.filter((x) => held.includes(x.platform))) pressNotes.current.push({ platform: v.platform, why: await lostWhy(lost, v.platform === "wordpress" ? fresh.site?.connectionId : undefined) });
          if (epoch.current !== ep) return false;
          const named = targets.map((v) => v.platform).filter((p) => held.includes(p));
          onShown.push(() => release(id, named));
          going = targets.filter((v) => !held.includes(v.platform));
          channels.splice(0, channels.length, ...channels.filter((c) => !held.includes(versionKeyOfChannel(c.channel))));
          lost = null;
          if (channels.length === 0) pressKeys.current = new Set();
        }
      } else lost = null;
      if (!lost && fresh.changed && going.some(isWpArticle)) {
        for (const v of going.filter(isWpArticle)) pressNotes.current.push({ platform: v.platform, why: fresh.changed });
        going = going.filter((v) => !isWpArticle(v));
        channels.splice(0, channels.length, ...channels.filter((c) => c.channel !== "wordpress"));
      }
      if (!lost && going.some(isWpArticle) && channels.some((c) => c.channel === "wordpress")) {
        const already = await sentBefore(id, going.find(isWpArticle)!);
        if (epoch.current !== ep) return false;
        if (already) {
          onShown.push(already.told);
          for (const v of going.filter(isWpArticle)) pressNotes.current.push({ platform: v.platform, why: already.why });
          going = going.filter((v) => !isWpArticle(v));
          channels.splice(0, channels.length, ...channels.filter((c) => c.channel !== "wordpress"));
        }
      }
      if (!lost && channels.length === 0) {
        if (pressNotes.current.length > 0) {
          describeNow();
          noticeSet();
        }
        return false;
      }
      const sending = lost ? lost.body.channels : channels;
      const key = going.map((v) => v.platform).join("+");
      const article = sending.some((c) => c.channel === "wordpress") ? going.find(isWpArticle) : undefined;
      const held = lost;
      const keeper = held ? { keyFor: () => held.key, claim: () => ({ key: held.key, body: held.body }), clear: () => {} } : keeperFor(nowKeys, key);
      const fingerprint = held ? held.fingerprint : JSON.stringify(channels);
      const args = { title: held ? held.body.title : postTitle(going[0]!.text), source: held ? held.body.source : sourceFor(going[0]!, id), channels: sending, timezone: held ? held.body.timezone : zoneRef.current };
      // the request an article goes in, read before it goes: it is what is kept if no reply comes
      const request = article ? keeper.claim(fingerprint, () => nowBody(args)) : null;
      // ★the same key again is a repeat even when its record was let go (the keeper still holds the words)
      const repeat = !!held || (!!request && sentKeys.current.has(request.key));
      if (request) sentKeys.current.add(request.key);
      if (article && request && !held) setLost(id, { action: "now", intent: wpIntent(article, null), platforms: going.map((v) => v.platform), key: request.key, body: request.body, fingerprint });
      let plan;
      try {
        plan = await commitNow({ fingerprint, keeper, ...args });
      } catch (e) {
        // ★A commit whose reply was lost may have been made: its key is KEPT (here and for any retry of one of these channels), so the same press again replays that commit and never makes a second post
        const unanswered = !!article && (!isRefusal(e) || (repeat && beforeLookup(e)));
        if (article && !unanswered) setLost(id, null);
        // ★a first send clearly refused made nothing, so its key is as if never sent. A repeat's stays: the reply before it was lost
        if (request && isRefusal(e) && !repeat) sentKeys.current.delete(request.key);
        if (epoch.current !== ep) return false;
        if (isRefusal(e) && !unanswered) unconfirmed.current.delete(key);
        else unconfirmed.current.set(key, going.map((v) => v.platform));
        setNotice({
          tone: "warn",
          bold: unanswered ? "Not confirmed." : "Nothing was published.",
          rest: withNotes(isRefusal(e) ? `${say(e, "The post was not accepted")}. ${unanswered ? `${NOT_CONFIRMED} ` : ""}Your text is still here.` : article ? `${NOT_CONFIRMED} Your text is still here.` : "We could not confirm whether it was made. Press Publish now again: it will not make a second post. Your text is still here."),
          ...(again ? { retry: only } : {}),
        });
        noticeSet();
        return false;
      }
      unconfirmed.current.delete(key);
      if (!again) pressKeys.current = new Set(going.map((v) => v.platform));
      else for (const v of going) pressKeys.current.add(v.platform);
      const result = await sendAllNow(plan);
      await settleEntries(going, result.planId, result.entries, ep);
      // ★only now: a reload while the posts were going out still has the request
      if (article) {
        setLost(id, null);
        toldSent.current.delete(id);
      }
      // said again after the last send, so nothing held before it is lost from the line
      if (pressNotes.current.length > 0 && epoch.current === ep) {
        describeNow();
        noticeSet();
      }
      return true;
    } finally {
      busyRef.current = false;
      setBusy("idle");
    }
  }

  /** Put what each entry said on its version and on the batch, and say it in one line. */
  async function settleEntries(targets: PageVersion[], planId: string, entries: NowEntry[], ep = epoch.current) {
    // the draft was left while the posts were going out (a business switch): they went out, and what they said is not written onto the page that replaced it
    if (epoch.current !== ep) return;
    for (const e of entries) {
      if (epoch.current !== ep) return;
      const key = versionKeyOfChannel(e.channel);
      const v = targets.find((t) => t.platform === key);
      if (!v) continue;
      sent.current.set(key, { planId, entry: e });
      // ★ONLY WHAT THE SCHEDULER SAID IS RECORDED. Published and failed are its word; a post still going out (queued) is on the calendar and will be sent, so it is scheduled. An item that was never
      // confirmed sent (unsent) or is waiting for someone's approval is NOT marked: the version stays a draft, so it is not locked and can be sent again.
      if (e.state === "published") await recordFor(v, "published", e.itemId, undefined, undefined, ep);
      else if (e.state === "failed") await recordFor(v, "failed", e.itemId, e.message, undefined, ep);
      else if (e.state === "queued") await recordFor(v, "scheduled", e.itemId, undefined, undefined, ep);
    }
    if (epoch.current !== ep) return;
    if (batchRef.current) writeSent(batchRef.current, sent.current);
    await syncRecorded();
    // a post that went out on Facebook or Instagram is on that channel's posts list now
    for (const e of entries) {
      const key = versionKeyOfChannel(e.channel);
      if (e.state === "published" && (key === "facebook" || key === "instagram")) void qc.invalidateQueries({ queryKey: ["meta-content", key, "posts"] });
    }
    void qc.invalidateQueries({ queryKey: ["scheduler:items"] });
    invalidateCreateLists(qc);
    describeNow();
    setPollTick((n) => n + 1);
  }

  const notesLine = () => pressNotes.current.map((n) => `${versionName(n.platform)}: ${n.why}`).join(" ");
  const withNotes = (rest: string) => [rest, notesLine()].filter(Boolean).join(" ");

  /** The one line above the tabs, from what the channels of this press last said. */
  function describeNow() {
    const entries = [...sent.current.entries()].filter(([k]) => pressKeys.current.has(k)).map(([, v]) => v.entry);
    const nameOf = (e: NowEntry) => versionName(versionKeyOfChannel(e.channel));
    const published = entries.filter((e) => e.state === "published").map(nameOf);
    const bad = entries.filter((e) => e.state === "failed" || e.state === "unsent");
    const later = entries.filter((e) => e.state === "queued" || e.state === "waiting");
    const line = resultLine(published, bad.map(nameOf));
    const notes = [...bad, ...later].map((e) => e.message).filter(Boolean).join(" ");
    if (!line && later.length > 0) return setNotice({ tone: "info", bold: "It is on its way.", rest: withNotes(notes), ...(entries.some((e) => e.reconnect) ? { reconnect: true } : {}) });
    if (!line) {
      // only what was held: named by its channel
      const [first, ...more] = pressNotes.current;
      if (first) setNotice({ tone: "warn", bold: `${versionName(first.platform)}:`, rest: [first.why, ...more.map((n) => `${versionName(n.platform)}: ${n.why}`)].join(" ") });
      return;
    }
    setNotice({
      tone: line.tone === "good" && later.length === 0 && pressNotes.current.length === 0 ? "good" : "info",
      bold: line.bold,
      rest: withNotes(`${line.rest}${later.length > 0 ? ` ${later.map(nameOf).join(" and ")} ${later.length === 1 ? "is" : "are"} still going out; the calendar follows it.` : ""}${bad.length > 0 && notes ? ` ${notes}` : ""}`.trim()),
      ...(bad.length > 0 ? { retry: bad.map((e) => versionKeyOfChannel(e.channel)) } : {}),
      // ★the fix is on Connected accounts: the link stays for every channel that needs a reconnect
      ...(entries.some((e) => e.reconnect) ? { reconnect: true } : {}),
    });
  }

  // an item still being sent, or waiting to retry, is read back a few times so the line follows it: ONE read per plan, and a failed read never stops the next
  useEffect(() => {
    const queued = [...sent.current.entries()].filter(([, s]) => s.entry.state === "queued");
    if (queued.length === 0 || busy !== "idle" || pollTries.current >= settlePolling.tries) return;
    const t = setTimeout(async () => {
      pollTries.current += 1;
      try {
        const byPlan = new Map<string, NowEntry[]>();
        for (const [, q] of queued) byPlan.set(q.planId, [...(byPlan.get(q.planId) ?? []), q.entry]);
        let changed = false;
        for (const [planId, entries] of byPlan) {
          const next = await refreshQueued({ planId, entries });
          for (const e of next.entries) {
            const key = versionKeyOfChannel(e.channel);
            const before = sent.current.get(key);
            if (!before || before.entry.state === e.state) continue;
            sent.current.set(key, { planId, entry: e });
            changed = true;
            const v = [live.current.orig, ...live.current.versions].find((x) => x?.platform === key);
            if (v) await recordFor(v, e.state === "published" ? "published" : e.state === "failed" ? "failed" : "scheduled", e.itemId, e.state === "failed" ? e.message : undefined);
          }
        }
        if (changed) {
          await syncRecorded();
          for (const [k, q] of sent.current) if (q.entry.state === "published" && (k === "facebook" || k === "instagram")) void qc.invalidateQueries({ queryKey: ["meta-content", k, "posts"] });
          if (batchRef.current) writeSent(batchRef.current, sent.current);
          describeNow();
        }
      } catch {
        // the next read tries again; the line keeps what it last said
      } finally {
        setPollTick((n) => n + 1);
      }
    }, settlePolling.delayMs);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the poll follows the tick; the helpers read refs and the latest state through closures re-made each render
  }, [pollTick, busy]);

  /**
   * Send only this version again. An item that never reached the api is sent again; one the provider refused is published as a NEW post for this channel only.
   * ★A COMMIT WHOSE REPLY WAS LOST KEEPS ITS KEY. When the last press could not confirm its commit, the retry of any channel in it repeats THAT press under the same key (and so the same plan,
   * the same time), never a fresh commit for one channel: the first commit may have made the post, and a second one would be a second public post.
   * A refusal says why and leaves the version as it was.
   */
  async function retry(platform: string) {
    const held = sent.current.get(platform);
    const v = [live.current.orig, ...live.current.versions].find((x) => x?.platform === platform);
    if (!v || busyRef.current || stillLoading()) return;
    pollTries.current = 0;
    if (held && (held.entry.state === "unsent" || held.entry.state === "queued" || held.entry.state === "waiting")) {
      busyRef.current = true;
      setBusy("publishing");
      pressNotes.current = [];
      const open = isWpArticle(v) ? await settleOpenArticle(v, epoch.current) : true;
      if (open !== true) {
        busyRef.current = false;
        setBusy("idle");
        if (open === "new") await publish([platform], true);
        else describeNow();
        return;
      }
      try {
        const next = await sendNow(held.planId, held.entry);
        pressKeys.current.add(platform);
        await settleEntries([v], held.planId, [next]);
      } catch (e) {
        setNotice({ tone: "warn", bold: `${versionName(platform)} did not go out.`, rest: `${say(e, "The calendar did not accept it")}. Nothing was posted there.`, retry: [platform] });
      } finally {
        busyRef.current = false;
        setBusy("idle");
      }
      return;
    }
    const lost = [...unconfirmed.current.values()].find((platforms) => platforms.includes(platform));
    if (lost) {
      await publish(lost, true);
      return;
    }
    // a refused one is a new post: its old commit was confirmed (the key was cleared with it), so this is a new key for a new post
    await publish([platform], true);
  }

  /** Leave a draft that is not a Create draft (or any draft) for a clean page: nothing of it is kept, so no action can use its id. */
  function leaveBatch(opts?: { address?: boolean; keepDrafts?: boolean }) {
    const leaving = batchRef.current ?? batchParam;
    if (leaving) {
      setLeft(leaving);
      qc.removeQueries({ queryKey: ["content-create-batch", batchBiz, leaving] });
    }
    hydratedFor.current = null;
    epoch.current += 1;
    loadedAt.current = null;
    setMadeHere(null);
    setBatch(null);
    setOrig(null);
    setVersions([]);
    setTextState(seedText);
    // ★ONE address rewrite per move: a caller that goes straight on to another draft says so (address: false) and rewrites it once itself
    if (opts?.address !== false) { if (opts?.keepDrafts) onBatch(null, { keepDrafts: true }); else onBatch(null); }
  }

  function startNew(opts?: { address?: boolean; keepDrafts?: boolean }) {
    sent.current.clear();
    pressKeys.current.clear();
    scheduleKeys.current.clear();
    nowKeys.current.clear();
    unconfirmed.current.clear();
    pendingWritten.current = [];
    leaveBatch(opts);
    setNotice(null);
    setTextState("");
  }

  // a REAL business switch: leave the draft and start empty (it is the other business's; reading it here could only fail)
  useEffect(() => {
    if (!bizKey || draftBiz.current === null || draftBiz.current === bizKey) return;
    draftBiz.current = bizKey;
    if (batchRef.current ?? batchParam) startNew();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs on the business change only; startNew reads refs and the latest state through its closure
  }, [bizKey]);

  const loadingNow = zoneState === "loading" || (!!batchParam && madeHere !== batchParam && left !== batchParam && hydratedFor.current !== batchParam && batchQuery.isPending);
  // the actions read this ref (their closures are older than the render that finished loading)
  loadingRef.current = loadingNow;
  const continueDraft = !batchId && !batchParam && latest.data?.draft && text.trim() === "" ? { id: latest.data.draft.id, title: latest.data.draft.title, updatedAt: latest.data.draft.updatedAt } : null;
  const loadError = batchParam && madeHere !== batchParam && left !== batchParam && hydratedFor.current !== batchParam && batchQuery.isError ? { message: say(batchQuery.error, "That draft could not be opened"), retry: () => void batchQuery.refetch() } : batchParam && left !== batchParam && batchQuery.data && !batchQuery.data.create ? { message: "That is not a Create draft", retry: leaveBatch } : batchParam && left !== batchParam && madeHere !== batchParam && batchQuery.data?.create && !batchQuery.data.create.updatedAt && !loadedAt.current ? { message: "This draft could not be opened. Try again.", retry: () => void batchQuery.refetch() } : null;
  loadErrorRef.current = !!loadError;

  return {
    text,
    versions,
    original,
    all,
    connected,
    connections,
    integrationsError: !integrations.isPending && integrations.isError,
    integrationsPending: integrations.isPending,
    batchId,
    loadError,
    loading: loadingNow || (heldUnloaded() && !loadError),
    zone: { name: zoneLabel(zone), id: zone, state: zoneState, retry: retryZone, source: zoneSource },
    best,
    curHash,
    stale,
    fit: { rows, recommendations: fitQuery.data?.recommendations ?? [], platformFitId: fitQuery.data?.platformFitId, pending: fitQuery.isFetching, failed: fitQuery.isError },
    notice,
    viewerNote,
    busy,
    continueDraft,
    linkedin: { options: authorOptions, active: activeAuthor, set: setAuthorKey, ready: linkedinReady, failed: linkedinFailed && connected.includes("linkedin"), retry: () => void identity.refetch() },
    xPeaks,
    blogConnected,
    blogStates,
    retryIntegrations: () => void integrations.refetch(),
    integrationsFailed: !integrations.isPending && integrations.isError && !integrations.data,
    setText,
    setOriginalChannel,
    unsaved: batchId ? !!orig?.dirty || versions.some((v) => v.dirty) : text.trim() !== "",
    setVersionText,
    liveTextOf,
    rewriting,
    markRewriting,
    setVersionThread,
    setVersionTitle,
    setVersionSettings,
    setWhen,
    seeSite,
    showSite,
    wp,
    setVersionMedia,
    setTime,
    problems,
    keep,
    write,
    remove,
    saveDraft,
    schedule,
    publish: (only) => publish(only),
    retry,
    reload,
    sendForApproval,
    dismissNotice: () => setNotice(null),
    startNew,
    // ★The draft is taken AT ONCE (its id is the batch every action uses) and actions wait for it to load, so nothing can make a second draft while the first is read.
    adoptDraft: (id: string) => {
      batchRef.current = id;
      loadedAt.current = null;
      bump();
      setLeft(null);
      onBatch(id);
    },
    openDraft: (id: string) => {
      if (batchRef.current === id) { onBatch(id); return; }
      startNew({ address: false });
      batchRef.current = id;
      loadedAt.current = null;
      bump();
      // ★`left` keeps the OLD draft's id until the address reaches the new one (the old id is still the page's batchParam this render, and must not be read or hydrated again); it is cleared only if it is this very draft being opened again
      setLeft((cur) => (cur === id ? null : cur));
      onBatch(id);
    },
  };
}
