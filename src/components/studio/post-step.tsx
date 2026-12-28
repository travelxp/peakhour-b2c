"use client";

import { useBusinessZoneState } from "@/hooks/use-business-zone";
import { ZoneGateNote } from "@/components/shared/zone-gate-note";
import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ApiError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { SchedulerComposer } from "@/components/scheduler/scheduler-composer";
import { FLOW_KEYS } from "@/hooks/use-studio-flow";
import { studioApi, type AdHandoff, type OrganicHandoff, type ShortenedFor } from "@/lib/api/creative-studio";
import { scheduler } from "@/lib/scheduler/client";
import { sourceTextHash } from "@/lib/scheduler/source-hash";
import { STUDIO_ROUTES } from "@/lib/studio";
import { STUDIO_COPY } from "@/lib/studio-copy";
import { adPlatformLabel, adPlatformOf, captionLength, captionProblem, channelByKey, channelLabel, createDraftLink, mediaFor, shortenedLines, tallShape, type ReadyVersion } from "@/lib/studio-publish";
import { cn } from "@/lib/utils";

import { formatInBusinessZone, DATETIME_MEDIUM } from "@/lib/zoned-format";
const P = STUDIO_COPY.post;

export interface PostVersion {
  id: string;
  channel: string;
  label: string;
  width: number;
  height: number;
  /** The shape the api says this size is: Create takes only a feed one. */
  format: ReadyVersion["format"];
  /** Already scheduled or posted from Studio. */
  sent?: true;
}

/**
 * ★The sizes a plan was committed for, or may have been (an answer that was lost). Kept for the page's life, not the step's: Back, or closing the sheet, unmounts the step while the scheduler still sends what is due.
 */
const mayBeSent = new Set<string>();
/** Only the api's own "no" proves nothing was planned: a 5xx, a timeout or a lost answer may have been taken. */
const refused = (e: unknown): boolean => e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 408;

export type PostWhen = "now" | "later";

export interface PostStepViewProps {
  status: "loading" | "error" | "ready";
  versions: PostVersion[];
  media: Array<{ versionId: string; url: string }>;
  channels: string[];
  captions: Record<string, string>;
  onCaption: (channel: string, text: string) => void;
  when: PostWhen;
  onWhen: (w: PostWhen) => void;
  /** The scheduler's own time picker, shown for "Pick a time" once every caption is fine. */
  schedule: React.ReactNode;
  posting: boolean;
  /** The business zone is not known yet (reading, failed or none): says why, and "Post it now" waits. */
  zoneNote?: React.ReactNode;
  failure?: string;
  onPostNow: () => void;
  onRetry: () => void;
  onBack: () => void;
  onUseInAd: () => void;
  adPending: boolean;
  /** Content › Create with the picture attached; absent for words and while no size can go. */
  create?: { href: string; size: string; textLeftOut?: true };
  /** The shape's name ("Story", "Reel") when that shape is why Create is not offered. */
  createNotFor?: string;
  /** A Story or Reel picture: Peakhour cannot publish either, so the captions, the time, Post it and Schedule it are not shown and a line says why. */
  tallOnly?: "story" | "reel";
  /** What Make's "Where will you use it?" said: that way on comes first, above the captions. */
  chosenUse?: "post" | "ad";
  adNote?: { text: string; growthHref: string; shortened?: string[] };
  adError?: string;
  onSaveForLater: () => void;
  done?: { text: string };
  disclosure: string;
  /** Words only: there is no picture to wait for, so a channel with none is not held back, and the loading words say words. */
  wordsOnly?: boolean;
}

/**
 * Step two of the sheet (UX spec S13): the caption for each channel, when, and the one act that is the approval to publish. Nothing goes out
 * until Post it or Schedule it is pressed. "Use in an ad" hands the picture to the Ad Engine as a review row; it never spends ad budget.
 */
export function PostStepView(p: PostStepViewProps) {
  if (p.status === "loading") {
    return (
      <div aria-busy="true" aria-label={p.wordsOnly ? P.preparingWords : P.preparing} className="space-y-2">
        <p role="status" className="text-sm text-muted-foreground">
          {p.wordsOnly ? P.preparingWords : P.preparing}
        </p>
        <Skeleton className="h-32 rounded-lg" />
      </div>
    );
  }
  if (p.status === "error") {
    return (
      <div role="alert" className="space-y-2 rounded-lg border p-3 text-sm">
        <p>{p.wordsOnly ? P.prepareFailedWords : P.prepareFailed}</p>
        <div className="flex gap-2">
          <Button type="button" size="sm" variant="outline" className="h-11" onClick={p.onRetry}>
            {STUDIO_COPY.refusal.tryAgain}
          </Button>
          <Button type="button" size="sm" variant="ghost" className="h-11" onClick={p.onBack}>
            {P.back}
          </Button>
        </div>
      </div>
    );
  }
  if (p.done) {
    return (
      <div className="space-y-3" data-slot="studio-post-done">
        <p role="status" className="text-base font-semibold">
          {p.done.text}
        </p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button asChild className="h-12">
            <Link href="/dashboard/calendar">{P.seeCalendar}</Link>
          </Button>
          <Button asChild variant="outline" className="h-12">
            <Link href={STUDIO_ROUTES.home}>{P.makeAnother}</Link>
          </Button>
        </div>
      </div>
    );
  }
  const problems = p.channels.map((c) => captionProblem(p.captions[c] ?? "", c));
  // A post that was approved as a picture post never goes out as words alone: a channel with no picture holds the whole step.
  const noPicture = p.wordsOnly ? [] : p.channels.filter((c) => mediaFor(c, p.versions, p.media).length === 0);
  const anyProblem = problems.some(Boolean) || noPicture.length > 0;
  const first = p.chosenUse === "ad" || (p.chosenUse === "post" && p.create) ? p.chosenUse : undefined;
  const notFor = p.tallOnly ? P.noTall[p.tallOnly] : !p.create && p.createNotFor ? P.createFeedOnly(p.createNotFor) : undefined;
  const createButton = p.create && (
    <Button asChild variant={first === "post" ? "default" : "outline"} className="h-11">
      {/* no prefetch: the address holds the caption, so each letter typed would be a new page to fetch */}
      <Link prefetch={false} href={p.create.href}>{P.writeInCreate}</Link>
    </Button>
  );
  const adButton = (
    <Button type="button" variant={first === "ad" ? "default" : "outline"} className="h-11" disabled={p.adPending} onClick={p.onUseInAd}>
      {P.useInAd}
    </Button>
  );
  const adResult = (
    <>
      {p.adNote && (
        <div role="status" className="space-y-2 text-sm">
          <p>{p.adNote.text}</p>
          {p.adNote.shortened?.map((line) => (
            <p key={line} data-slot="studio-post-shortened">
              {line}
            </p>
          ))}
          <Button asChild size="sm" variant="outline" className="h-11">
            <Link href={p.adNote.growthHref}>{P.openGrowth}</Link>
          </Button>
        </div>
      )}
      {p.adError && (
        <p role="alert" className="text-sm text-destructive">
          {p.adError}
        </p>
      )}
      <p className="text-xs text-muted-foreground">{P.adBudget}</p>
    </>
  );
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto" data-slot="studio-post-step">
      {first && (
        <section className="space-y-2 rounded-lg border bg-muted/40 p-3" data-slot="studio-chosen-use">
          <p className="text-sm font-medium">{P.chose[first]}</p>
          {first === "post" ? createButton : adButton}
          {first === "post" && p.create && <p className="text-xs text-muted-foreground">{createNote(p.create)}</p>}
          {first === "ad" && adResult}
        </section>
      )}
      {notFor && p.chosenUse === "post" && (
        <section className="space-y-2 rounded-lg border bg-muted/40 p-3" data-slot="studio-chosen-use">
          <p className="text-sm font-medium">{P.chose.post}</p>
          <p className="text-sm text-muted-foreground">{notFor}</p>
        </section>
      )}
      {p.channels.map((c, i) => {
        const label = channelLabel(c);
        const text = p.captions[c] ?? "";
        const max = channelByKey(c)?.captionMax;
        const mine = p.versions.filter((v) => v.channel === c);
        const problem = problems[i];
        const id = `studio-caption-${c}`;
        return (
          <fieldset key={c} className="space-y-2 rounded-lg border p-3">
            <legend className="px-1 text-sm font-semibold">{label}</legend>
            {mine.length > 0 && <p className="text-xs text-muted-foreground">{mine.map((v) => `${v.label} ${v.width} × ${v.height}`).join(", ")}</p>}
            <div className="flex gap-2 overflow-x-auto pb-1">
              {mine.map((v) => {
                const url = p.media.find((m) => m.versionId === v.id)?.url;
                return url ? (
                  // eslint-disable-next-line @next/next/no-img-element -- merchant media stays off the optimiser (see MediaImage)
                  <img key={v.id} src={url} alt={`${label} ${v.label}`} width={72} height={72} className="h-20 w-auto rounded-md border" style={{ aspectRatio: `${v.width} / ${v.height}` }} />
                ) : null;
              })}
            </div>
            {!p.tallOnly && (
              <>
                <Label htmlFor={id} className="text-sm">
                  {P.captionFor(label)}
                </Label>
                <Textarea
                  id={id}
                  value={text}
                  rows={4}
                  aria-invalid={problem === "too_long"}
                  aria-describedby={`${id}-count`}
                  onChange={(e) => p.onCaption(c, e.target.value)}
                />
                <p id={`${id}-count`} className={cn("text-xs", problem ? "text-destructive" : "text-muted-foreground")} aria-live="polite">
                  {max !== undefined ? P.captionCount(captionLength(text), max) : null}
                  {problem === "too_long" && max !== undefined && ` ${P.captionTooLong(label, max)}`}
                  {problem === "required" && ` ${P.captionRequired}`}
                </p>
              </>
            )}
          </fieldset>
        );
      })}

      {noPicture.length > 0 && (
        <p role="alert" className="text-sm text-destructive">
          {noPicture.map((c) => P.noPicture(channelLabel(c))).join(" ")}
        </p>
      )}

      {/* ★Owner 2026-12-28: a Story or Reel picture has no way to go out (the scheduler would send it as a feed post, in a shape Instagram refuses), so nothing here offers to. */}
      {!p.tallOnly && (
        <>
          <p className="text-xs text-muted-foreground">{p.disclosure}</p>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">{P.when}</legend>
            <div role="radiogroup" aria-label={P.when} className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
              {(["now", "later"] as const).map((w) => (
                <button
                  key={w}
                  type="button"
                  role="radio"
                  aria-checked={p.when === w}
                  onClick={() => p.onWhen(w)}
                  className={cn(
                    "h-11 rounded-md px-3 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    p.when === w ? "bg-background shadow-sm" : "text-muted-foreground",
                  )}
                >
                  {w === "now" ? P.now : P.later}
                </button>
              ))}
            </div>
          </fieldset>

          {p.failure && (
            <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {p.failure}{" "}
              <Link href="/dashboard/calendar" className="font-medium underline underline-offset-2">
                {P.seeCalendar}
              </Link>
            </p>
          )}

          {p.when === "now" ? (
            <>
              {p.zoneNote}
              <Button type="button" className="h-12" disabled={anyProblem || p.posting || Boolean(p.zoneNote)} aria-busy={p.posting} onClick={p.onPostNow}>
                {p.posting ? P.posting : P.postIt}
              </Button>
            </>
          ) : anyProblem ? (
            <p className="text-sm text-muted-foreground">{P.captionRequired}</p>
          ) : (
            p.schedule
          )}
        </>
      )}

      <div className="space-y-2 border-t pt-3">
        <div className="flex flex-wrap gap-2">
          {first !== "post" && createButton}
          {first !== "ad" && adButton}
          <Button type="button" variant="ghost" className="h-11" onClick={p.onSaveForLater}>
            {P.saveForLater}
          </Button>
          <Button type="button" variant="ghost" className="h-11" onClick={p.onBack}>
            {P.back}
          </Button>
        </div>
        {first !== "post" && p.create && <p className="text-xs text-muted-foreground">{createNote(p.create)}</p>}
        {notFor && p.chosenUse !== "post" && <p className="text-xs text-muted-foreground">{notFor}</p>}
        {first !== "ad" && adResult}
      </div>
    </div>
  );
}

const createNote = (c: { size: string; textLeftOut?: true }): string => (c.textLeftOut ? `${P.createTakes(c.size)} ${P.createNoText}` : P.createTakes(c.size));

const apiMessage = (e: unknown, fallback: string): string => (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.message ? e.message : fallback);

/**
 * The post step, wired: saves the chosen sizes as published files (free, repeatable; `handoff`), then Post it goes through the existing
 * scheduler (commit a plan for now and publish it, exactly as the Meta composer does) and Pick a time shows the scheduler's own composer. The
 * sizes are marked posted or scheduled on the creative once the scheduler has taken them.
 */
export function PostStep({
  creativeId,
  versions,
  headlineFallback,
  words,
  chosenUse,
  onBack,
  onClose,
}: {
  creativeId: string;
  versions: PostVersion[];
  headlineFallback: string;
  /** Words only: the one option card going out and the channels chosen for it. There are no sizes, so `versions` is empty. */
  words?: { previewId: string; channels: string[] };
  /** Make's "Where will you use it?", when the merchant answered it with a post or an ad. */
  chosenUse?: "post" | "ad";
  onBack: () => void;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const ids = useMemo(() => (words ? [words.previewId] : versions.map((v) => v.id).sort()), [versions, words]);
  const channels = useMemo(() => (words ? words.channels : [...new Set(versions.map((v) => v.channel))]), [versions, words]);
  const handoff = useQuery<OrganicHandoff>({
    queryKey: ["studio-handoff", creativeId, words ? "words" : "sizes", ids.join(",")],
    queryFn: () => (words ? studioApi.handoffWordsOrganic(creativeId, words.previewId) : studioApi.handoffOrganic(creativeId, ids)),
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const [edited, setEdited] = useState<Record<string, string>>({});
  const [when, setWhen] = useState<PostWhen>("now");
  const [done, setDone] = useState<{ text: string } | undefined>();
  const [failure, setFailure] = useState<string | undefined>();
  const [adNote, setAdNote] = useState<{ text: string; growthHref: string; shortened?: string[] } | undefined>();
  const [adError, setAdError] = useState<string | undefined>();
  // One plan per press of Post it: a retry after a failed send re-sends the plan that exists instead of committing a second one.
  const planRef = useRef<{ planId: string; hash: string } | null>(null);
  // Channels that already took the post: a retry after a partial failure sends only the ones that did not, and a plan committed
  // again after an edit leaves them out (the scheduler sends a due item on its own, so a skipped item would still post twice).
  const postedRef = useRef<Set<string>>(new Set());

  // ★From the press of Post it or Schedule it, Create is not offered these sizes: a channel that went out, and one that failed (the scheduler sends a due item on its own), would both post twice.
  // A refusal takes back only what THIS press marked: a size an earlier press may have sent stays marked.
  const [sent, setSent] = useState<ReadonlySet<string>>(() => new Set(mayBeSent));
  const commitPlan: typeof scheduler.commitPlan = async (body, opts) => {
    const marked = ids.filter((id) => !mayBeSent.has(id));
    for (const id of marked) mayBeSent.add(id);
    setSent(new Set(mayBeSent));
    try {
      return await scheduler.commitPlan(body, opts);
    } catch (e) {
      if (refused(e)) for (const id of marked) mayBeSent.delete(id);
      setSent(new Set(mayBeSent));
      throw e;
    }
  };

  const captions = useMemo(() => {
    const base = handoff.data?.caption.text || headlineFallback;
    return Object.fromEntries(channels.map((c) => [c, edited[c] ?? base]));
  }, [channels, edited, handoff.data, headlineFallback]);
  const media = useMemo(() => handoff.data?.media ?? [], [handoff.data]);
  const entries = useMemo(
    () => channels.map((c) => ({ channel: c, payload: { text: (captions[c] ?? "").trim(), mediaUrls: words ? [] : mediaFor(c, versions, media) } })),
    [channels, captions, versions, media, words],
  );
  const source = useMemo(
    () => ({ sourceType: "ad_hoc" as const, sourceTextHash: sourceTextHash(`${creativeId}|${ids.join(",")}|${entries.map((e) => `${e.channel}:${e.payload.text}`).join("|")}`) }),
    [creativeId, ids, entries],
  );
  const title = (handoff.data?.caption.headline || headlineFallback || STUDIO_COPY.shortlist.untitled).slice(0, 120);

  // Recording where it went is a courtesy after the post or the schedule: its failure never undoes either. A words option is recorded by its channels, a picture by its sizes.
  const confirm = (verIds: string[], state: "scheduled" | "published", doneChannels: string[] = []) =>
    (words ? doneChannels.length === 0 : verIds.length === 0)
      ? Promise.resolve(undefined)
      : (words ? studioApi.confirmWordsHandoff(creativeId, words.previewId, doneChannels, state) : studioApi.confirmHandoff(creativeId, verIds, state))
          .catch(() => undefined)
          .finally(() => {
            void qc.invalidateQueries({ queryKey: [FLOW_KEYS.creative] });
            if (words) void qc.invalidateQueries({ queryKey: [FLOW_KEYS.shortlist] });
          });

  const zoneState = useBusinessZoneState(); // TZONE: the plan is on the business zone, never the browser's nor a held UTC: "Post it now" waits until it is known
  const postNow = useMutation({
    mutationFn: async () => {
      const alreadyPosted = channels.filter((c) => postedRef.current.has(c)).map((c) => ({ channel: c, published: true }));
      if (alreadyPosted.length === channels.length) return alreadyPosted;
      if (!zoneState.zone) throw new Error(P.schedulerRefused);
      let planId = planRef.current && planRef.current.hash === source.sourceTextHash ? planRef.current.planId : undefined;
      if (!planId) {
        // The words changed since the last press: the plan that was committed for the old words must not go out later as a duplicate.
        if (planRef.current) await scheduler.cancelPlan(planRef.current.planId).catch(() => undefined);
        const plan = await commitPlan({
          title,
          source,
          channels: entries.filter((e) => !postedRef.current.has(e.channel)),
          staggerStrategy: "synchronized",
          canonicalScheduledAtUtc: new Date().toISOString(),
          timezone: zoneState.zone ?? "",
        });
        planId = plan.planId;
        planRef.current = { planId, hash: source.sourceTextHash };
      }
      const { items } = await scheduler.listItems({ planId, limit: 20 });
      const results: Array<{ channel: string; published: boolean }> = alreadyPosted;
      for (const it of items) {
        if (postedRef.current.has(it.channel)) continue;
        if (it.status === "published") {
          postedRef.current.add(it.channel);
          results.push({ channel: it.channel, published: true });
          continue;
        }
        try {
          const r = await scheduler.publishItemNow(it._id);
          if (r.published) postedRef.current.add(it.channel);
          results.push({ channel: it.channel, published: r.published });
        } catch {
          results.push({ channel: it.channel, published: false });
        }
      }
      return results;
    },
    onSuccess: async (results) => {
      void qc.invalidateQueries({ queryKey: ["scheduler:items"] });
      const ok = new Set(results.filter((r) => r.published).map((r) => r.channel));
      const verIds = versions.filter((v) => ok.has(v.channel)).map((v) => v.id);
      // a picture's record is waited for (as before); a words option's is bookkeeping and never holds the answer back
      const recorded = confirm(verIds, "published", [...ok]);
      if (!words) await recorded;
      const failed = results.filter((r) => !r.published).map((r) => channelLabel(r.channel));
      if (failed.length === 0 && results.length > 0) {
        setFailure(undefined);
        setDone({ text: P.posted });
      } else {
        setFailure(failed.length > 0 ? failed.map((n) => P.notPosted(n)).join(" ") : P.schedulerRefused);
      }
    },
    onError: (e) => setFailure(apiMessage(e, P.schedulerRefused)),
  });

  const useInAd = useMutation({
    mutationFn: async () => {
      if (!words) return studioApi.handoffAd(creativeId, ids);
      // Words go to an ad per Ad Engine platform (Facebook and Instagram are one); a channel the Ad Engine does not run says so and nothing is made for it.
      const byPlatform = new Map<string, string>();
      for (const c of words.channels) {
        const platform = adPlatformOf(c);
        if (platform && !byPlatform.has(platform)) byPlatform.set(platform, c);
      }
      const asked = [...byPlatform.entries()];
      const made = await Promise.allSettled(asked.map(([, c]) => studioApi.handoffWordsAd(creativeId, words.previewId, c)));
      const ok = made.flatMap((m) => (m.status === "fulfilled" ? m.value.adCreatives : []));
      const bad = made.find((m): m is PromiseRejectedResult => m.status === "rejected");
      if (ok.length === 0) throw bad ? bad.reason : new Error("no ad was made");
      // The words were written once; going to a platform with tighter limits they are cut (free, no new call) and the merchant is told what was shortened.
      const shortened: ShortenedFor[] = made.flatMap((m, i) => (m.status === "fulfilled" && m.value.shortened?.length ? [{ platform: asked[i]![0], parts: m.value.shortened }] : []));
      return { adCreativeId: ok[0]!.adCreativeId, adCreatives: ok, note: "", shortenedFor: shortened } satisfies AdHandoff;
    },
    onSuccess: (r: AdHandoff) => {
      // A channel the Ad Engine does not run is said, never left out silently.
      const missing = words ? words.channels.filter((c) => !r.adCreatives.some((a) => a.platform === adPlatformOf(c))) : [];
      setAdError(missing.length > 0 ? P.adNotFor(missing.map(channelLabel).join(", ")) : undefined);
      const names = r.adCreatives.length > 1 ? r.adCreatives.map((a) => adPlatformLabel(a.platform)).join(", ") : "";
      const shortened = shortenedLines(r.shortenedFor ?? []);
      setAdNote({ text: r.adCreatives.length > 1 ? P.adAddedFor(names) : P.adAdded, growthHref: "/dashboard/growth/campaigns/creatives", ...(shortened.length > 0 ? { shortened } : {}) });
    },
    onError: (e) => setAdError(apiMessage(e, STUDIO_COPY.refusal.wentWrong)),
  });

  const schedule = (
    <SchedulerComposer
      key={ids.join(",")}
      source={source}
      title={title}
      channels={entries}
      submitLabel={P.scheduleIt}
      hideListingOption
      commit={commitPlan}
      onScheduled={(r) => {
        // only the channels the plan was committed for are recorded, never every channel the sheet offered
        void confirm(ids, "scheduled", [...new Set(r.resolvedTimes.map((t) => t.channel))]);
        const at = r.resolvedTimes[0]?.scheduledAtUtc;
        setDone({ text: P.scheduled(at ? formatInBusinessZone(at, undefined, DATETIME_MEDIUM) : "") });
      }}
    />
  );

  return (
    <PostStepView
      status={handoff.isError ? "error" : handoff.data ? "ready" : "loading"}
      versions={versions}
      media={media}
      channels={channels}
      captions={captions}
      onCaption={(c, t) => {
        setEdited((e) => ({ ...e, [c]: t }));
        setFailure(undefined);
      }}
      when={when}
      onWhen={setWhen}
      schedule={schedule}
      posting={postNow.isPending}
      zoneNote={zoneState.ready ? null : <ZoneGateNote zone={zoneState} />}
      failure={failure}
      onPostNow={() => {
        setFailure(undefined);
        postNow.mutate();
      }}
      onRetry={() => void handoff.refetch()}
      onBack={onBack}
      onUseInAd={() => useInAd.mutate()}
      adPending={useInAd.isPending}
      create={words ? undefined : (createDraftLink(versions, media, captions, P.createLabel, sent) ?? undefined)}
      createNotFor={words || versions.length === 0 || versions.some((v) => v.format === "feed") ? undefined : versions[0]!.label}
      tallOnly={!words && versions.every((v) => tallShape(v.format)) ? tallShape(versions[0]?.format) : undefined}
      chosenUse={chosenUse}
      adNote={adNote}
      adError={adError}
      onSaveForLater={() => {
        toast.success(words ? P.savedWords : P.saved);
        onClose();
      }}
      done={done}
      disclosure={handoff.data?.disclosure ?? P.disclosure}
      {...(words ? { wordsOnly: true } : {})}
    />
  );
}
