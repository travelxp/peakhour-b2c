"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ApiError } from "@/lib/api";
import { contentCreate, type CreateBatchDto, type VersionEditDto } from "@/lib/api/content-create";
import { createDraft } from "@/lib/api/content";
import { recommendPlatforms, repurpose, type BlogDraftResult, type PlatformRecommendation, type RepurposeQuoteTokens } from "@/lib/api/repurpose";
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
  articles: BlogDraftResult[];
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
  write: (platforms: string[], tokens: RepurposeQuoteTokens, how: "add" | "again" | "update") => Promise<boolean>;
  remove: (platform: string) => Promise<void>;
  saveDraft: () => Promise<void>;
  schedule: (only?: string[]) => Promise<void>;
  publish: (only?: string[]) => Promise<void>;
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
  const [articles, setArticles] = useState<BlogDraftResult[]>([]);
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
    enabled: !!batchParam,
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
    setBatchId(dto.id);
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
  /** Save the original and every unlocked version. Returns false (and says why) when it did not save: nothing is sent after a failed save. */
  async function persist(extra: { keep?: Record<string, string> } = {}): Promise<boolean> {
    if (!batchId || !orig) return true;
    const body = {
      originalText: text.trim(),
      originalHash: curHash,
      originalMediaUrls: orig.mediaUrls,
      versions: versions
        .filter((v) => !isLocked(v.state))
        .map<VersionEditDto>((v) => ({
          platform: v.platform,
          text: v.text,
          ...(v.thread ? { thread: v.thread } : {}),
          mediaUrls: v.mediaUrls,
          ...(extra.keep?.[v.platform] ? { writtenFromHash: extra.keep[v.platform] } : {}),
        })),
    };
    try {
      const r = await contentCreate.save(batchId, body);
      setOrig((o) => (o ? { ...o, dirty: false, savedText: text } : o));
      setVersions((vs) =>
        vs.map((v) => ({ ...v, dirty: false, savedText: v.text, edited: v.edited || r.edited.includes(v.platform), writtenFromHash: extra.keep?.[v.platform] ?? v.writtenFromHash })),
      );
      return true;
    } catch (e) {
      toast.error(`${say(e, "Couldn't save the draft")}. Your text is still here.`);
      return false;
    }
  }

  const adoptBatch = (id: string) => {
    setBatchId(id);
    onBatch(id);
  };

  async function refetchBatch(id: string, keepTimes = true) {
    const dto = await contentCreate.get(id);
    hydrate(dto, keepTimes);
    return dto;
  }

  async function saveDraft() {
    if (busyRef.current) return;
    if (!text.trim()) return;
    busyRef.current = true;
    setBusy("saving");
    try {
      if (batchId) {
        if (await persist()) toast.success(`Draft saved with ${versions.length + 1} version${versions.length === 0 ? "" : "s"}.`);
        return;
      }
      try {
        await createDraft({ text: text.trim(), channel: origChannel ?? "linkedin", contentCategory: "social_post" });
        toast.success("Draft saved. Find it in Needs your OK.");
      } catch {
        toast.error("Couldn't save the draft. Your text is still here.");
      }
    } finally {
      busyRef.current = false;
      setBusy("idle");
    }
  }

  async function keep(platform: string) {
    const v = versions.find((x) => x.platform === platform);
    if (!v) return;
    patchVersion(platform, { writtenFromHash: curHash });
    if (batchId) await persist({ keep: { [platform]: curHash } });
  }

  // ── Repurpose ──
  async function write(platforms: string[], tokens: RepurposeQuoteTokens, how: "add" | "again" | "update"): Promise<boolean> {
    if (busyRef.current || !orig || !text.trim() || platforms.length === 0) return false;
    busyRef.current = true;
    setBusy("writing");
    setNotice(null);
    try {
      // the words on the server are the words the writers see: save first, so an edit is not lost to the write
      if (batchId && !(await persist())) return false;
      const res = await repurpose(
        {
          source: { type: "ad_hoc", title: postTitle(text) ?? "Post", text: text.trim(), hasMedia: orig.mediaUrls.length > 0, ...(orig.mediaUrls.length > 0 ? { mediaUrls: orig.mediaUrls } : {}) },
          platforms,
          // the fit row is for the first press only: it is one answer to one question, and a second press would be short-circuited by it
          ...(!batchId && fitQuery.data?.platformFitId && how === "add" ? { platformFitId: fitQuery.data.platformFitId } : {}),
          create: {
            ...(batchId ? { batchId } : { originalChannel: orig.platform, ...(orig.mediaUrls.length > 0 ? { originalMediaUrls: orig.mediaUrls } : {}) }),
            originalText: text.trim(),
            originalHash: curHash,
          },
        },
        tokens,
      );
      const written = new Set(res.adaptations.map((a) => a.platform));
      if (res.blogDrafts.length > 0) setArticles((a) => [...a.filter((x) => !res.blogDrafts.some((b) => b.channel === x.channel)), ...res.blogDrafts]);
      for (const f of res.failedPlatforms) toast.error(`${channelName(f.platform)} could not be written. You were not charged for it.`);
      if (!res.socialPostId || written.size === 0) {
        if (res.blogDrafts.length > 0) toast.success(`${res.blogDrafts.map((b) => channelName(b.channel)).join(" and ")} article written. It is waiting in Needs your OK.`);
        else if (res.failedPlatforms.length === 0) toast.info("Nothing was written. You were not charged.");
        return res.blogDrafts.length > 0;
      }
      const wasNew = !batchId;
      const id = res.socialPostId;
      // a post already scheduled or published before it had a batch: its state is told to the new batch (the scheduler item is the proof)
      if (wasNew && orig.state !== "draft" && orig.scheduledItemId) {
        await contentCreate.record(id, orig.platform, { state: orig.state === "published" ? "published" : "scheduled", itemId: orig.scheduledItemId }).catch(() => undefined);
      }
      adoptBatch(id);
      await refetchBatch(id);
      void qc.invalidateQueries({ queryKey: ["content-create-latest"] });
      toast.success(
        how === "add" ? `${written.size} version${written.size === 1 ? "" : "s"} written` : how === "again" ? `${channelName([...written][0]!)} written again` : `${channelName([...written][0]!)} updated from the original`,
      );
      return true;
    } catch (e) {
      toast.error(`${say(e, "Couldn't write the versions")}. ${e instanceof ApiError && e.code === "QUOTE_NOT_HONOURED" ? "The price changed: look at it again. " : ""}You were not charged.`);
      if (e instanceof ApiError && e.code === "QUOTE_NOT_HONOURED") void qc.resetQueries({ queryKey: ["repurpose-quote"] });
      return false;
    } finally {
      busyRef.current = false;
      setBusy("idle");
    }
  }

  async function remove(platform: string) {
    if (!batchId) return;
    try {
      await contentCreate.remove(batchId, platform);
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
  const targetsOf = (only?: string[]) => schedulable(all).filter((v) => !only || only.includes(v.platform));
  const sourceFor = (v: PageVersion): CommitPlanRequest["source"] => ({ sourceType: "ad_hoc", sourceTextHash: sourceTextHash(`${v.platform}|${v.text}|${(v.thread ?? []).join("|")}|${v.mediaUrls.join(",")}`) });

  /** Record what the scheduler item says about a version, on the batch (when there is one) and on the page. */
  async function recordFor(v: PageVersion, state: "scheduled" | "published" | "failed", itemId: string, reason?: string, when?: string) {
    const patch: Partial<PageVersion> = { state, scheduledItemId: itemId, failReason: state === "failed" ? (reason ?? null) : null, ...(when ? { scheduledAt: when } : {}) };
    if (v.original) patchOrig(patch);
    else patchVersion(v.platform, patch);
    if (!batchId) return;
    await contentCreate.record(batchId, v.platform, { state, itemId, ...(reason ? { reason } : {}) }).catch(() => toast.error(`${channelName(v.platform)} went out, but its mark on this draft could not be saved. Reload the page to see it.`));
  }

  async function schedule(only?: string[]) {
    if (busyRef.current) return;
    const targets = targetsOf(only);
    if (targets.length === 0) return;
    busyRef.current = true;
    setBusy("scheduling");
    setNotice(null);
    try {
      if (!(await persist())) return;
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
          const body: CommitPlanRequest = { title: postTitle(v.text), source: sourceFor(v), channels, staggerStrategy: "synchronized", canonicalScheduledAtUtc: when, timezone: detectTimezone() };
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
  /** One plan for this press (this minute), each version sent on its own; what each said is recorded on the version. */
  async function publish(only?: string[]) {
    if (busyRef.current) return;
    const targets = targetsOf(only);
    if (targets.length === 0) return;
    busyRef.current = true;
    setBusy("publishing");
    setNotice(null);
    pollTries.current = 0;
    try {
      if (!(await persist())) return;
      const channels: CommitPlanRequest["channels"] = [];
      for (const v of targets) {
        const ch = asComposeChannel(v.platform);
        if (!ch || versionProblems(ch, v, linkedinReady).length > 0) continue;
        channels.push(...versionChannel(ch, v, author));
      }
      if (channels.length === 0) return;
      const key = targets.map((v) => v.platform).join("+");
      let plan;
      try {
        plan = await commitNow({ fingerprint: JSON.stringify(channels), keeper: keeperFor(nowKeys, key), title: postTitle(targets[0]!.text), source: sourceFor(targets[0]!), channels });
      } catch (e) {
        setNotice({
          tone: "warn",
          bold: "Nothing was published.",
          rest: isRefusal(e) ? `${say(e, "The post was not accepted")}. Your text is still here.` : "We could not confirm whether it was made. Press Publish now again: it will not make a second post. Your text is still here.",
        });
        return;
      }
      const result = await sendAllNow(plan);
      await settleEntries(targets, result.planId, result.entries);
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
    describeNow(entries);
    setPollTick((n) => n + 1);
  }

  function describeNow(entries: NowEntry[]) {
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

  // an item still being sent, or waiting to retry, is read back a few times so the line follows it
  useEffect(() => {
    const queued = [...sent.current.values()].filter((s) => s.entry.state === "queued");
    if (queued.length === 0 || busy !== "idle" || pollTries.current >= settlePolling.tries) return;
    const t = setTimeout(async () => {
      pollTries.current += 1;
      const planId = queued[0]!.planId;
      const next = await refreshQueued({ planId, entries: queued.map((q) => q.entry) });
      let changed = false;
      for (const e of next.entries) {
        const key = versionKeyOfChannel(e.channel);
        const before = sent.current.get(key);
        if (before && before.entry.state !== e.state) {
          sent.current.set(key, { planId, entry: e });
          changed = true;
          const v = all.find((x) => x.platform === key);
          if (v) await recordFor(v, e.state === "published" ? "published" : e.state === "failed" ? "failed" : "scheduled", e.itemId, e.state === "failed" ? e.message : undefined);
        }
      }
      if (changed) describeNow([...sent.current.values()].map((s) => s.entry));
      setPollTick((n) => n + 1);
    }, settlePolling.delayMs);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the poll follows the tick; the helpers read refs and the latest state through closures re-made each render
  }, [pollTick, busy]);

  /** Send only this version again: an item that never reached the api is sent again, one the provider refused is published as a new post for this channel only. */
  async function retry(platform: string) {
    const held = sent.current.get(platform);
    const v = all.find((x) => x.platform === platform);
    if (!v || busyRef.current) return;
    if (held && (held.entry.state === "unsent" || held.entry.state === "queued")) {
      busyRef.current = true;
      setBusy("publishing");
      try {
        const next = await sendNow(held.planId, held.entry);
        await settleEntries([v], held.planId, [next]);
        // the other channels' lines stay: say all of them
        describeNow([...sent.current.values()].map((s) => s.entry));
      } finally {
        busyRef.current = false;
        setBusy("idle");
      }
      return;
    }
    sent.current.delete(platform);
    nowKeys.current.delete(platform);
    patchVersionOrOrig(v, { state: "draft", failReason: null });
    await publish([platform]);
    describeNow([...sent.current.values()].map((s) => s.entry));
  }
  const patchVersionOrOrig = (v: PageVersion, patch: Partial<PageVersion>) => (v.original ? patchOrig(patch) : patchVersion(v.platform, patch));

  function startNew() {
    sent.current.clear();
    scheduleKeys.current.clear();
    nowKeys.current.clear();
    hydrated.current = false;
    setBatchId(null);
    onBatch(null);
    setOrig(null);
    setVersions([]);
    setArticles([]);
    setNotice(null);
    setTextState("");
  }

  const continueDraft = !batchId && !batchParam && latest.data?.draft && text.trim() === "" ? { id: latest.data.draft.id, versions: latest.data.draft.versions } : null;
  const loadError = batchParam && batchQuery.isError ? { message: say(batchQuery.error, "That draft could not be opened"), retry: () => void batchQuery.refetch() } : batchParam && batchQuery.data && !batchQuery.data.create ? { message: "That is not a Create draft", retry: () => onBatch(null) } : null;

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
    loading: !!batchParam && batchQuery.isPending,
    curHash,
    stale,
    fit: { rows, recommendations: fitQuery.data?.recommendations ?? [], platformFitId: fitQuery.data?.platformFitId, pending: fitQuery.isFetching, failed: fitQuery.isError },
    articles,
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
    publish,
    retry,
    dismissNotice: () => setNotice(null),
    startNew,
    adoptDraft: (id: string) => onBatch(id),
  };
}
