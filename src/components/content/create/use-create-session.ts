"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ApiError } from "@/lib/api";
import { contentCreate, type CreateBatchDto, type VersionEditDto } from "@/lib/api/content-create";
import { recommendPlatforms, repurpose, type PlatformRecommendation, type RepurposeQuoteTokens } from "@/lib/api/repurpose";
import { xApi } from "@/lib/api/x";
import { scheduler } from "@/lib/scheduler/client";
import { detectTimezone } from "@/lib/scheduler/format";
import { commitNow, isRefusal, refreshQueued, sendAllNow, sendNow, settlePolling, type NowEntry } from "@/lib/scheduler/publish-now";
import { createKeyKeeper } from "@/lib/scheduler/idempotency-key";
import { sourceTextHash } from "@/lib/scheduler/source-hash";
import { buildAuthorOptions } from "@/lib/linkedin-composer";
import { metaComposeTargets } from "@/lib/meta-compose";
import { contentHubIntegrationsQuery } from "@/lib/nav-queries";
import { channelName } from "@/lib/channel-catalogue";
import { postTitle, fitRows, type FitRow } from "@/lib/content-create";
import {
  asComposeChannel,
  defaultTime,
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
} from "@/lib/content-create-versions";
import { useLinkedInIdentity } from "@/app/(site)/dashboard/content/linkedin/_components/composer-identity";
import type { ComposeChannel } from "@/lib/compose-channel";
import type { CommitPlanRequest } from "@/lib/scheduler/types";

/**
 * Content > Create, the session: the original, its versions, and everything the page does with them. The api owns each version's state (`/v1/content/repurposed`);
 * this holds the words the merchant is typing, the time chosen for each version and what the last press said. Nothing here calls a provider.
 *
 * ★WHAT IS SENT IS WHAT IS SHOWN. Schedule and Publish now first SAVE the draft (so the saved words are the sent words), then commit; each version is its own scheduler plan
 * (its own time) and its own state is recorded from the scheduler item afterwards.
 */

export type Notice = { tone: "good" | "info" | "warn"; bold: string; rest: string; retry?: string[] } | null;

export interface Session {
  text: string;
  versions: PageVersion[];
  original: PageVersion | null;
  all: PageVersion[];
  connected: ComposeChannel[];
  integrationsError: boolean;
  integrationsPending: boolean;
  batchId: string | null;
  loadError: { message: string; retry: () => void } | null;
  loading: boolean;
  curHash: string;
  stale: PageVersion[];
  fit: { rows: FitRow[]; recommendations: PlatformRecommendation[]; platformFitId: string | undefined; pending: boolean; failed: boolean };
  notice: Notice;
  busy: "idle" | "writing" | "saving" | "scheduling" | "publishing";
  continueDraft: { id: string; versions: number } | null;
  linkedin: { options: ReturnType<typeof buildAuthorOptions>; active: string | null; set: (k: string) => void; ready: boolean };
  xPeaks: number | null | undefined;
  setText: (t: string) => void;
  setVersionText: (platform: string, t: string) => void;
  setVersionThread: (platform: string, parts: string[]) => void;
  setVersionMedia: (platform: string, urls: string[]) => void;
  setTime: (platform: string, local: string) => void;
  problems: (v: PageVersion) => string[];
  keep: (platform: string) => Promise<void>;
  write: (platforms: string[], tokens: RepurposeQuoteTokens, how: "add" | "again" | "update") => Promise<string[]>;
  remove: (platform: string) => Promise<void>;
  saveDraft: () => Promise<void>;
  schedule: (only?: string[]) => Promise<void>;
  publish: (only?: string[]) => Promise<boolean>;
  retry: (platform: string) => Promise<void>;
  dismissNotice: () => void;
  startNew: () => void;
  adoptDraft: (id: string) => void;
}

const FIT_PAUSE_MS = 900;

/** The api's words for a refused call, else ours. */
const say = (e: unknown, fallback: string): string => (e instanceof Error && e.message ? e.message.replace(/[.\s]+$/, "") : fallback);

function originalOf(text: string, channel: ComposeChannel | null, now: Date): PageVersion | null {
  if (!channel) return null;
  return {
    platform: channel,
    original: true,
    text,
    thread: null,
    whatChanged: null,
    hashtags: [],
    firstComment: null,
    mediaUrls: [],
    state: "draft",
    writtenFromHash: null,
    edited: false,
    scheduledItemId: null,
    scheduledAt: null,
    failReason: null,
    dirty: false,
    savedText: text,
    time: defaultTime(0, now),
  };
}

export function useCreateSession({ seedText, batchParam, onBatch }: { seedText: string; batchParam: string | null; onBatch: (id: string | null) => void }): Session {
  const qc = useQueryClient();
  const nowRef = useRef(new Date());
  const [orig, setOrig] = useState<PageVersion | null>(null);
  const [versions, setVersions] = useState<PageVersion[]>([]);
  const [text, setTextState] = useState(seedText);
  const [batchId, setBatchId] = useState<string | null>(batchParam);
  /** The draft this page made itself (the address only caught up): its own state is newer than any read, so it is not read again. */
  const [madeHere, setMadeHere] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState<Session["busy"]>("idle");
  const [authorKey, setAuthorKey] = useState<string | null>(null);
  const hydrated = useRef(false);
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
  const integrations = useQuery(contentHubIntegrationsQuery);
  const identity = useLinkedInIdentity();
  const connected = useMemo<ComposeChannel[]>(() => {
    const rows = integrations.data?.integrations ?? [];
    const has = (p: string) => rows.some((r) => r.provider === p && r.connected === true);
    const out: ComposeChannel[] = [];
    if (has("linkedin_content") || identity.data) out.push("linkedin");
    const meta = metaComposeTargets(rows).map((t) => t.channel);
    if (meta.includes("instagram")) out.push("instagram");
    if (meta.includes("facebook")) out.push("facebook");
    if (has("x")) out.push("x");
    if (meta.includes("threads")) out.push("threads");
    return out;
  }, [integrations.data, identity.data]);
  const liIdentity = identity.data;
  const authorOptions = useMemo(() => (liIdentity ? buildAuthorOptions(liIdentity) : []), [liIdentity]);
  const activeAuthor = authorKey ?? (liIdentity?.activePageId ? `org:${liIdentity.activePageId}` : authorOptions[0]?.value) ?? null;
  const authorPersonUrn = liIdentity?.person.urn;
  const author = useMemo(
    () => (authorPersonUrn && activeAuthor && authorOptions.some((o) => o.value === activeAuthor) ? { authorKey: activeAuthor, personUrn: authorPersonUrn } : null),
    [authorPersonUrn, activeAuthor, authorOptions],
  );

  // ── an existing draft ──
  const batchQuery = useQuery({
    queryKey: ["content-create-batch", batchParam],
    enabled: !!batchParam && madeHere !== batchParam,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    queryFn: () => contentCreate.get(batchParam!),
  });
  const latest = useQuery({
    queryKey: ["content-create-latest"],
    enabled: !batchParam && !batchId && seedText === "",
    staleTime: 60_000,
    retry: false,
    queryFn: () => contentCreate.latest(),
  });

  const hydrate = useCallback((dto: CreateBatchDto, keepTimes: boolean) => {
    if (!dto.create) return;
    const mapped = toPageVersions(dto.create.versions, nowRef.current, keepTimes ? [...(orig ? [orig] : []), ...versions] : []);
    const o = mapped.find((v) => v.original) ?? null;
    setOrig(o);
    setVersions(mapped.filter((v) => !v.original));
    setTextState(o?.text ?? dto.create.originalText);
    setBatch(dto.id);
  }, [orig, versions]);

  useEffect(() => {
    if (hydrated.current || !batchQuery.data) return;
    hydrated.current = true;
    // this page wrote the batch itself (the address only caught up): what is on screen is newer than the read
    if (orig && batchId === batchQuery.data.id) return;
    if (batchQuery.data.create) hydrate(batchQuery.data, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per read; orig and batchId are only consulted at that moment
  }, [batchQuery.data, hydrate]);

  // the original on screen, for the channel it goes out on
  const batchOrigChannel = orig && batchId ? orig.platform : null;
  const origChannel: ComposeChannel | null = (batchOrigChannel ? asComposeChannel(batchOrigChannel) : null) ?? originalChannel(connected);
  useEffect(() => {
    if (orig || batchParam || !origChannel) return;
    setOrig(originalOf(text, origChannel, nowRef.current));
  }, [orig, batchParam, origChannel, text]);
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
    queryKey: ["content-create-fit", fitText, origMedia.length > 0],
    enabled: fitText.length >= 20 && connected.length > 0,
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: () => recommendPlatforms({ type: "ad_hoc", title: fitText.slice(0, 80), text: fitText, hasMedia: origMedia.length > 0, ...(origMedia.length > 0 ? { mediaUrls: origMedia } : {}) }),
  });
  const rows = useMemo(() => fitRows(connected, fitQuery.data?.recommendations), [connected, fitQuery.data]);

  // ── what X would cost ──
  const xVersion = all.find((v) => v.platform === "x" && !isLocked(v.state));
  const xTexts = xVersion ? [xVersion.text.trim(), ...(xVersion.thread ?? []).map((t) => t.trim())].filter(Boolean) : [];
  const xQuote = useQuery({
    queryKey: ["content-create-x-quote", xTexts],
    enabled: xTexts.length > 0,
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
  const setVersionText = (platform: string, t: string) => patchVersion(platform, { text: t, dirty: true });
  const setVersionThread = (platform: string, parts: string[]) => patchVersion(platform, { thread: parts, dirty: true });
  const setVersionMedia = (platform: string, urls: string[]) => {
    if (orig && platform === orig.platform) patchOrig({ mediaUrls: urls, dirty: true });
    else patchVersion(platform, { mediaUrls: urls, dirty: true });
  };
  const setTime = (platform: string, local: string) => {
    if (orig && platform === orig.platform) patchOrig({ time: local });
    else patchVersion(platform, { time: local });
  };
  const linkedinReady = !!author;
  const problems = (v: PageVersion): string[] => {
    const ch = asComposeChannel(v.platform);
    return ch ? versionProblems(ch, v, linkedinReady) : [];
  };

  // ── saving ──
  /** Mirrors of the latest state, read by the async actions below (their closures are older than the keys pressed while they wait). */
  const live = useRef({ orig, versions, text });
  useEffect(() => {
    live.current = { orig, versions, text };
  });
  const batchRef = useRef<string | null>(batchParam);
  const setBatch = (id: string | null) => {
    batchRef.current = id;
    setBatchId(id);
  };

  /** Save the original and every unlocked version. Returns false (and says why) when it did not save: nothing is sent after a failed save. Only what was saved is marked saved: a key typed meanwhile stays unsaved. */
  async function persist(extra: { keep?: Record<string, string> } = {}): Promise<boolean> {
    const id = batchRef.current;
    const o = live.current.orig;
    if (!id || !o) return true;
    const sentText = live.current.text;
    // ★An empty original is never saved (and nothing is sent after it): the api would refuse it, and a draft with no post is not a draft.
    if (!sentText.trim()) {
      toast.error("Write the post first. Nothing was sent.");
      return false;
    }
    const sentVersions = live.current.versions.filter((v) => !isLocked(v.state));
    const body = {
      originalText: sentText.trim(),
      originalHash: originalHash(sentText),
      originalMediaUrls: o.mediaUrls,
      versions: sentVersions.map<VersionEditDto>((v) => ({
        platform: v.platform,
        text: v.text,
        ...(v.thread && v.thread.some((t) => t.trim()) ? { thread: v.thread } : {}),
        mediaUrls: v.mediaUrls,
        ...(extra.keep?.[v.platform] ? { writtenFromHash: extra.keep[v.platform] } : {}),
      })),
    };
    try {
      const r = await contentCreate.save(id, body);
      const same = (a: string[] | null, b: string[] | null) => JSON.stringify(a) === JSON.stringify(b);
      setOrig((cur) => (cur && cur.mediaUrls.join() === o.mediaUrls.join() && live.current.text === sentText ? { ...cur, dirty: false, savedText: sentText } : cur));
      setVersions((vs) =>
        vs.map((v) => {
          const sv = sentVersions.find((x) => x.platform === v.platform);
          const unchanged = !!sv && sv.text === v.text && same(sv.thread, v.thread) && sv.mediaUrls.join() === v.mediaUrls.join();
          return {
            ...v,
            ...(unchanged ? { dirty: false, savedText: v.text } : {}),
            edited: v.edited || r.edited.includes(v.platform),
            writtenFromHash: extra.keep?.[v.platform] ?? v.writtenFromHash,
          };
        }),
      );
      return true;
    } catch (e) {
      toast.error(`${say(e, "Couldn't save the draft")}. Your text is still here.`);
      return false;
    }
  }

  const adoptBatch = (id: string) => {
    setMadeHere(id);
    setBatch(id);
    onBatch(id);
  };

  /**
   * The draft this press belongs to, made when there is none: scheduling or publishing the original (or saving a draft) needs a batch to point at, and a press writes INTO it. Free: nothing
   * is written by a model. Null (and the reason shown) when it could not be made; nothing is sent after that.
   */
  async function ensureBatch(): Promise<string | null> {
    if (batchRef.current) return batchRef.current;
    const o = live.current.orig;
    const t = live.current.text;
    if (!o || !t.trim()) return null;
    try {
      const r = await contentCreate.create({ originalChannel: o.platform, originalText: t.trim(), originalHash: originalHash(t), ...(o.mediaUrls.length > 0 ? { originalMediaUrls: o.mediaUrls } : {}) });
      adoptBatch(r.id);
      void qc.invalidateQueries({ queryKey: ["content-create-latest"] });
      return r.id;
    } catch (e) {
      toast.error(`${say(e, "Couldn't start the draft")}. Your text is still here.`);
      return null;
    }
  }

  /**
   * Take the server's batch into the page. ★Only what the press changed is replaced: a version typed in since the save keeps the merchant's words (the write only replaced the channels it wrote),
   * and so does the original. The read also seeds the batch query's cache, so the page's own address change does not read it again.
   */
  async function refetchBatch(id: string, replace: Set<string>) {
    const dto = await contentCreate.get(id);
    qc.setQueryData(["content-create-batch", id], dto);
    if (!dto.create) return dto;
    const mapped = toPageVersions(dto.create.versions, nowRef.current, [...(live.current.orig ? [live.current.orig] : []), ...live.current.versions]);
    const serverOrig = mapped.find((v) => v.original) ?? null;
    setVersions((cur) =>
      mapped
        .filter((v) => !v.original)
        .map((sv) => {
          const mine = cur.find((c) => c.platform === sv.platform);
          if (!mine || replace.has(sv.platform) || !mine.dirty) return sv;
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

  async function saveDraft() {
    if (busyRef.current || !text.trim()) return;
    busyRef.current = true;
    setBusy("saving");
    try {
      const id = await ensureBatch();
      if (!id) return;
      if (await persist()) toast.success(`Draft saved with ${live.current.versions.length + 1} version${live.current.versions.length === 0 ? "" : "s"}.`);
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
    if (busyRef.current || !orig || !text.trim() || platforms.length === 0) return [];
    busyRef.current = true;
    setBusy("writing");
    setNotice(null);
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
      const written = [...new Set(res.adaptations.map((a) => a.platform))];
      for (const f of res.failedPlatforms) toast.error(`${channelName(f.platform)} could not be written. You were not charged for it.`);
      if (written.length === 0) {
        if (res.failedPlatforms.length === 0) toast.info("Nothing was written. You were not charged.");
        return [];
      }
      await refetchBatch(id, new Set(written));
      void qc.invalidateQueries({ queryKey: ["content-create-latest"] });
      toast.success(how === "add" ? `${written.length} version${written.length === 1 ? "" : "s"} written` : how === "again" ? `${channelName(written[0]!)} written again` : `${channelName(written[0]!)} updated from the original`);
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

  async function remove(platform: string) {
    const id = batchRef.current;
    if (!id) return;
    try {
      await contentCreate.remove(id, platform);
      setVersions((vs) => vs.filter((v) => v.platform !== platform));
      toast.success(`${channelName(platform)} version removed. The others are unchanged.`);
    } catch (e) {
      toast.error(`${say(e, "Couldn't remove it")}.`);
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

  /** Record what the scheduler item says about a version, on the batch and on the page. */
  async function recordFor(v: PageVersion, state: "scheduled" | "published" | "failed", itemId: string, reason?: string, when?: string) {
    const patch: Partial<PageVersion> = { state, scheduledItemId: itemId, failReason: state === "failed" ? (reason ?? null) : null, ...(when ? { scheduledAt: when } : {}) };
    if (v.original) patchOrig(patch);
    else patchVersion(v.platform, patch);
    const id = batchRef.current;
    if (!id) return;
    await contentCreate.record(id, v.platform, { state, itemId, ...(reason ? { reason } : {}) }).catch(() => toast.error(`${channelName(v.platform)} went out, but its mark on this draft could not be saved. Reload the page to see it.`));
  }

  async function schedule(only?: string[]) {
    if (busyRef.current) return;
    if (targetsOf(only).length === 0) return;
    busyRef.current = true;
    setBusy("scheduling");
    setNotice(null);
    try {
      const id = await ensureBatch();
      if (!id || !(await persist())) return;
      const targets = targetsOf(only);
      const done: string[] = [];
      const failed: Array<{ name: string; why: string }> = [];
      await Promise.all(
        targets.map(async (v) => {
          const ch = asComposeChannel(v.platform);
          const name = channelName(v.platform);
          const when = timeToUtc(v.time);
          const wrong = ch ? (versionProblems(ch, v, linkedinReady)[0] ?? timeProblem(v.time, new Date())) : "That channel cannot be sent from here.";
          if (!ch || !when || wrong) return void failed.push({ name, why: wrong ?? "Pick a date and time." });
          const channels = versionChannel(ch, v, author);
          const body: CommitPlanRequest = { title: postTitle(v.text), source: sourceFor(v, id), channels, staggerStrategy: "synchronized", canonicalScheduledAtUtc: when, timezone: detectTimezone() };
          const keeper = keeperFor(scheduleKeys, v.platform);
          try {
            const plan = await scheduler.commitPlan(body, { idempotencyKey: keeper.keyFor(body) });
            keeper.clear();
            const itemId = plan.scheduledItemIds[0];
            if (!itemId) return void failed.push({ name, why: "The calendar did not return the post. Check the calendar before you try again." });
            await recordFor(v, "scheduled", itemId, undefined, when);
            done.push(name);
          } catch (e) {
            // Only an answer from the api (a 4xx) proves nothing was scheduled. After a network error it may have been; the same key makes a second press safe.
            failed.push({ name, why: isRefusal(e) ? say(e, "It was not accepted") : "We could not confirm it was scheduled. Press Schedule again: it will not make a second post" });
          }
        }),
      );
      void qc.invalidateQueries({ queryKey: ["scheduler:items"] });
      void qc.invalidateQueries({ queryKey: ["content-create-latest"] });
      if (failed.length === 0) {
        toast.success(`${done.length} version${done.length === 1 ? "" : "s"} scheduled. They are on your calendar.`);
      } else {
        setNotice({ tone: "warn", bold: done.length > 0 ? `Scheduled ${done.join(" and ")}.` : "Nothing was scheduled.", rest: `${failed.map((f) => `${f.name}: ${f.why}`).join(". ")}. Your text is still here.` });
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
    if (busyRef.current) return false;
    if (targetsOf(only).length === 0) return false;
    busyRef.current = true;
    setBusy("publishing");
    if (!again) setNotice(null);
    pollTries.current = 0;
    try {
      const id = await ensureBatch();
      if (!id || !(await persist())) return false;
      const targets = targetsOf(only);
      const channels: CommitPlanRequest["channels"] = [];
      for (const v of targets) {
        const ch = asComposeChannel(v.platform);
        if (!ch || versionProblems(ch, v, linkedinReady).length > 0) continue;
        channels.push(...versionChannel(ch, v, author));
      }
      if (channels.length === 0) return false;
      const key = targets.map((v) => v.platform).join("+");
      let plan;
      try {
        plan = await commitNow({ fingerprint: JSON.stringify(channels), keeper: keeperFor(nowKeys, key), title: postTitle(targets[0]!.text), source: sourceFor(targets[0]!, id), channels });
      } catch (e) {
        setNotice({
          tone: "warn",
          bold: "Nothing was published.",
          rest: isRefusal(e) ? `${say(e, "The post was not accepted")}. Your text is still here.` : "We could not confirm whether it was made. Press Publish now again: it will not make a second post. Your text is still here.",
          ...(again ? { retry: only } : {}),
        });
        return false;
      }
      if (!again) pressKeys.current = new Set(targets.map((v) => v.platform));
      else for (const v of targets) pressKeys.current.add(v.platform);
      const result = await sendAllNow(plan);
      await settleEntries(targets, result.planId, result.entries);
      return true;
    } finally {
      busyRef.current = false;
      setBusy("idle");
    }
  }

  /** Put what each entry said on its version and on the batch, and say it in one line. */
  async function settleEntries(targets: PageVersion[], planId: string, entries: NowEntry[]) {
    for (const e of entries) {
      const key = versionKeyOfChannel(e.channel);
      const v = targets.find((t) => t.platform === key);
      if (!v) continue;
      sent.current.set(key, { planId, entry: e });
      if (e.state === "published") await recordFor(v, "published", e.itemId);
      else if (e.state === "failed") await recordFor(v, "failed", e.itemId, e.message);
      else await recordFor(v, "scheduled", e.itemId);
    }
    void qc.invalidateQueries({ queryKey: ["scheduler:items"] });
    void qc.invalidateQueries({ queryKey: ["content-create-latest"] });
    describeNow();
    setPollTick((n) => n + 1);
  }

  /** The one line above the tabs, from what the channels of this press last said. */
  function describeNow() {
    const entries = [...sent.current.entries()].filter(([k]) => pressKeys.current.has(k)).map(([, v]) => v.entry);
    const nameOf = (e: NowEntry) => channelName(versionKeyOfChannel(e.channel));
    const published = entries.filter((e) => e.state === "published").map(nameOf);
    const bad = entries.filter((e) => e.state === "failed" || e.state === "unsent");
    const later = entries.filter((e) => e.state === "queued" || e.state === "waiting");
    const line = resultLine(published, bad.map(nameOf));
    const notes = [...bad, ...later].map((e) => e.message).filter(Boolean).join(" ");
    if (!line && later.length > 0) return setNotice({ tone: "info", bold: "It is on its way.", rest: notes });
    if (!line) return;
    setNotice({
      tone: line.tone === "good" && later.length === 0 ? "good" : "info",
      bold: line.bold,
      rest: `${line.rest}${later.length > 0 ? ` ${later.map(nameOf).join(" and ")} ${later.length === 1 ? "is" : "are"} still going out; the calendar follows it.` : ""}${bad.length > 0 && notes ? ` ${notes}` : ""}`.trim(),
      ...(bad.length > 0 ? { retry: bad.map((e) => versionKeyOfChannel(e.channel)) } : {}),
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
        if (changed) describeNow();
      } catch {
        // the next read tries again; the line keeps what it last said
      } finally {
        setPollTick((n) => n + 1);
      }
    }, settlePolling.delayMs);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the poll follows the tick; the helpers read refs and the latest state through closures re-made each render
  }, [pollTick, busy]);

  /** Send only this version again: an item that never reached the api is sent again, one the provider refused is published as a new post for this channel only. A refusal says why and leaves the version as it was. */
  async function retry(platform: string) {
    const held = sent.current.get(platform);
    const v = [live.current.orig, ...live.current.versions].find((x) => x?.platform === platform);
    if (!v || busyRef.current) return;
    if (held && (held.entry.state === "unsent" || held.entry.state === "queued")) {
      busyRef.current = true;
      setBusy("publishing");
      try {
        const next = await sendNow(held.planId, held.entry);
        pressKeys.current.add(platform);
        await settleEntries([v], held.planId, [next]);
      } catch (e) {
        setNotice({ tone: "warn", bold: `${channelName(platform)} did not go out.`, rest: `${say(e, "The calendar did not accept it")}. Nothing was posted there.`, retry: [platform] });
      } finally {
        busyRef.current = false;
        setBusy("idle");
      }
      return;
    }
    // a refused one is a new post: the old plan's key and entry are dropped only once the new plan is committed
    nowKeys.current.delete(platform);
    await publish([platform], true);
  }

  function startNew() {
    sent.current.clear();
    pressKeys.current.clear();
    scheduleKeys.current.clear();
    nowKeys.current.clear();
    hydrated.current = false;
    setMadeHere(null);
    setBatch(null);
    onBatch(null);
    setOrig(null);
    setVersions([]);
    setNotice(null);
    setTextState("");
  }

  const continueDraft = !batchId && !batchParam && latest.data?.draft && text.trim() === "" ? { id: latest.data.draft.id, versions: latest.data.draft.versions } : null;
  const loadError = batchParam && madeHere !== batchParam && batchQuery.isError ? { message: say(batchQuery.error, "That draft could not be opened"), retry: () => void batchQuery.refetch() } : batchParam && batchQuery.data && !batchQuery.data.create ? { message: "That is not a Create draft", retry: () => onBatch(null) } : null;

  return {
    text,
    versions,
    original,
    all,
    connected,
    integrationsError: !integrations.isPending && integrations.isError,
    integrationsPending: integrations.isPending,
    batchId,
    loadError,
    loading: !!batchParam && madeHere !== batchParam && batchQuery.isPending,
    curHash,
    stale,
    fit: { rows, recommendations: fitQuery.data?.recommendations ?? [], platformFitId: fitQuery.data?.platformFitId, pending: fitQuery.isFetching, failed: fitQuery.isError },
    notice,
    busy,
    continueDraft,
    linkedin: { options: authorOptions, active: activeAuthor, set: setAuthorKey, ready: linkedinReady },
    xPeaks,
    setText,
    setVersionText,
    setVersionThread,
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
    dismissNotice: () => setNotice(null),
    startNew,
    adoptDraft: (id: string) => onBatch(id),
  };
}
