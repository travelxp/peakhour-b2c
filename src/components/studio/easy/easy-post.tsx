"use client";

import { focusHead } from "@/components/studio/easy/ads-steps";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ConnectTargetDialog } from "@/components/integrations/connect-target-dialog";
import { ScheduleTimePicker } from "@/components/scheduler/schedule-time-picker";
import { ZoneGateNote } from "@/components/shared/zone-gate-note";
import { CARD, Picture, WHEN } from "@/components/studio/easy/easy-start";
import { useBusinessZoneState } from "@/hooks/use-business-zone";
import { FLOW_KEYS, useConnectedChannels, useMetaLogin } from "@/hooks/use-studio-flow";
import { API_BASE_URL, ApiError } from "@/lib/api";
import { studioApi, type CreativeView, type FinalRow } from "@/lib/api/creative-studio";
import type { EasyPlan } from "@/lib/api/studio-easy";
import type { CommitPlanRequest } from "@/lib/scheduler/types";
import type { PostAttempt, PostDrafts } from "@/lib/studio-easy";
import { metaActionPurpose, withMetaLoginPurpose, type MetaLoginInfo } from "@/lib/integrations-meta";
import { commitPost, preparePost, refused, wentOf } from "@/lib/studio-post";
import { sourceTextHash } from "@/lib/scheduler/source-hash";
import { adWords } from "@/lib/studio-ads";
import { EASY_COPY as C } from "@/lib/studio-easy-copy";
import { STUDIO_COPY } from "@/lib/studio-copy";
import { STUDIO_PATHS } from "@/lib/studio-flow";
import { captionProblem, channelByKey, channelLabel, mediaFor, STUDIO_CHANNELS, tallShape } from "@/lib/studio-publish";
import { formatInBusinessZone } from "@/lib/zoned-format";

const RETURN_TO = "/dashboard/studio";
/** The api's provider slug for each channel Studio posts to (Facebook and Instagram are one Meta login). */
const PROVIDER: Record<string, string> = { facebook: "facebook", instagram: "facebook", linkedin: "linkedin_content", threads: "threads" };

/** The same address the Integrations page builds: a broken shared Meta login is replaced, not left behind a new content-only one. */
export const connectUrl = (channel: string, meta: MetaLoginInfo): string => {
  const provider = PROVIDER[channel] ?? channel;
  return withMetaLoginPurpose(
    `${API_BASE_URL}/v1/integrations/${provider}/authorize?returnTo=${encodeURIComponent(RETURN_TO)}`,
    provider === "facebook" ? metaActionPurpose(meta, channel === "facebook" ? "facebook_pages" : channel) : undefined,
  );
};

/**
 * The finished picture and the act that posts it: the channel's ready size is drawn and saved (free, repeatable), then ONE press commits the plan at the time shown,
 * which is the approval to post in public. A repeat of that press is the same plan (one Idempotency-Key per picture), so a lost answer never posts twice.
 */
export function EasyPost({
  view,
  final,
  plan,
  canMake,
  saved,
  draft,
  onDraft,
  onSaved,
  onScheduled,
  onKeep,
  focus,
}: {
  view: CreativeView;
  final: FinalRow;
  plan: EasyPlan;
  canMake: boolean;
  /** What is known of an earlier schedule of this picture, kept over a reload. */
  saved?: PostAttempt;
  onSaved: (post: PostAttempt | undefined) => void;
  /** What was set here before, and where it is kept. */
  draft?: PostDrafts;
  onDraft?: (p: Partial<PostDrafts>) => void;
  /** `earlier`: an earlier press's words are what is scheduled. `posted`: it is already out. */
  onScheduled: (when: string, channel: string, how?: { earlier?: string; posted?: true }) => void;
  onKeep: () => void;
  /** Reached by a step: the heading takes the focus. */
  focus?: boolean;
}) {
  const qc = useQueryClient();
  const connected = useConnectedChannels();
  const metaLogin = useMetaLogin();
  const keys = connected.data ?? [];
  const unsettled = saved?.finalId === final.id && saved.bodies.length > 0;
  // ★Never a channel the plan did not name. When the plan's cannot be used, or it named none (nothing suggested, or a wish Studio can't post to), the merchant chooses.
  const [choice, setChoice] = useState<string | null>(unsettled ? saved!.bodies[0]!.body.channels[0]!.channel : (draft?.channel ?? null));
  const planned = plan.channel?.key;
  const channel = choice ?? (planned && channelByKey(planned) ? planned : "");
  const label = channel ? channelLabel(channel) : "";
  const isConnected = keys.includes(channel);
  const preview = view.previews.find((p) => p.id === final.previewId);
  // A designed ad's own words stand in when the api gives no caption: each ad's differ, and nothing is made up.
  const headline = (preview?.ad ? adWords(preview) : preview?.headline) ?? "";

  const picture = useQuery({ queryKey: ["studio-final", view.id, final.id], queryFn: () => studioApi.finalView(view.id, final.id), staleTime: 4 * 60 * 1000, retry: false });

  // Free and repeatable: the channel's size that needs nothing more, then its published copy and the caption.
  const ready = useQuery({
    queryKey: ["studio-easy-post", view.id, final.id, channel],
    enabled: canMake && !!channel && isConnected && !tallShape(view.brief.format),
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    queryFn: () => preparePost(view, final.id, channel),
  });

  const zoneState = useBusinessZoneState();
  const [edited, setEdited] = useState<string | null>(draft?.text[final.id] ?? null);
  const text = edited ?? (ready.data?.caption || headline);
  // A suggested time that has passed is no time at all: the merchant chooses one.
  const suggested = useMemo(() => {
    const d = plan.suggestedAt ? new Date(plan.suggestedAt) : null;
    return d && d.getTime() > Date.now() ? d : null;
  }, [plan.suggestedAt]);
  const [picked, setPicked] = useState<Date | null>(draft?.times[final.id]?.date ?? null);
  const [zone, setZone] = useState<string | null>(draft?.times[final.id]?.timezone ?? null);
  useEffect(
    () => onDraft?.({ channel: choice, ...(edited !== null ? { text: { [final.id]: edited } } : {}), ...(picked ? { times: { [final.id]: { date: picked, ...(zone ? { timezone: zone } : {}) } } } : {}) }),
    [onDraft, final.id, choice, edited, picked, zone],
  );
  const [picking, setPicking] = useState(false);
  const when = picked ?? suggested;
  const timezone = zone ?? zoneState.zone;
  const whenText = when ? formatInBusinessZone(when, undefined, WHEN, timezone) : "";
  /** ★The time the picker shows is the time selected: with none suggested it is fixed once, here, and is what gets scheduled. */
  const openPicker = () => {
    setPicked((p) => p ?? suggested ?? new Date(Date.now() + 60 * 60 * 1000));
    setPicking(true);
  };

  const [busy, setBusy] = useState(false);
  const pressing = useRef(false);
  const post = useRef<PostAttempt>(saved?.finalId === final.id ? saved : { finalId: final.id, attempt: 0, bodies: [] });
  const keep = (next: PostAttempt) => {
    post.current = next;
    onSaved(next);
  };
  const [failure, setFailure] = useState<{ text: string; calendar: boolean } | null>(unsettled ? { text: C.scheduleUnsure, calendar: true } : null);
  const [connecting, setConnecting] = useState(false);
  const problem = captionProblem(text, channel);

  const approve = async () => {
    setFailure(null);
    const version = ready.data?.version;
    if (!version || pressing.current || !timezone) return;
    if (!when || when.getTime() <= Date.now()) {
      openPicker();
      setFailure({ text: C.pickTime, calendar: false });
      return;
    }
    if (problem) {
      setFailure({ text: problem === "required" ? STUDIO_COPY.post.captionRequired : STUDIO_COPY.post.captionTooLong(label, channelByKey(channel)!.captionMax), calendar: false });
      return;
    }
    pressing.current = true;
    setBusy(true);
    const body: CommitPlanRequest = {
      title: (plan.title || preview?.headline || headline).slice(0, 120),
      source: { sourceType: "ad_hoc", sourceTextHash: sourceTextHash(`${view.id}|${version.id}|${channel}:${text.trim()}`) },
      channels: [{ channel: channel as CommitPlanRequest["channels"][number]["channel"], payload: { text: text.trim(), mediaUrls: mediaFor(channel, [version], ready.data!.media) } }],
      staggerStrategy: "synchronized",
      canonicalScheduledAtUtc: when.toISOString(),
      timezone,
      // How this post is found again from a device that never saw it being made.
      meta: { studio: { creativeId: view.id, finalId: final.id, versionId: version.id } },
    };
    try {
      const { went, end } = await commitPost({
        finalId: final.id,
        next: { body, versionId: version.id },
        read: () => post.current,
        keep,
      });
      if (end !== "scheduled" && end !== "published") {
        setFailure({ text: C.didNotGo[end], calendar: true });
        return;
      }
      // Recording where it went is a courtesy: its failure never undoes the plan. It is the size that WENT that is recorded.
      if (went.versionId) await studioApi.confirmHandoff(view.id, [went.versionId], end).catch(() => undefined);
      void qc.invalidateQueries({ queryKey: [FLOW_KEYS.creative] });
      void qc.invalidateQueries({ queryKey: ["scheduler:items"] });
      const asked = wentOf({ body, versionId: version.id });
      const same = went.channel === asked.channel && went.text === asked.text && new Date(went.at).getTime() === new Date(asked.at).getTime();
      onScheduled(
        formatInBusinessZone(went.at, undefined, WHEN, went.timezone),
        channelLabel(went.channel),
        end === "published" ? { posted: true } : same ? undefined : { earlier: went.text },
      );
    } catch (e) {
      if (refused(e) && !(e instanceof ApiError && e.status === 409)) setFailure({ text: (e as ApiError).message, calendar: false });
      else setFailure({ text: C.scheduleUnsure, calendar: true });
    } finally {
      pressing.current = false;
      setBusy(false);
    }
  };

  const url = ready.data?.media[0]?.url ?? picture.data?.imageUrl;
  return (
    <section className={CARD} aria-labelledby="studio-easy-post" data-slot="studio-easy-post">
      <h2 id="studio-easy-post" ref={focus ? focusHead : undefined} tabIndex={-1} className="font-display text-xl font-semibold outline-none">
        {C.postTitle}
      </h2>
      <div className="grid items-start gap-5 md:grid-cols-[300px_minmax(0,1fr)]">
        <Picture src={url} alt={STUDIO_COPY.final.alt(headline, plan.products[0]?.title ?? "")} className="min-h-60" />
        <div className="space-y-3">
          {!canMake ? (
            <p className="text-sm text-muted-foreground">{C.viewerPost}</p>
          ) : connected.isError ? (
            <div role="alert" className="space-y-2 text-sm">
              <p>{STUDIO_COPY.sizes.loadFailed}</p>
              <Button type="button" variant="outline" className="h-11" onClick={() => void connected.refetch()}>
                {C.tryAgain}
              </Button>
            </div>
          ) : !connected.data ? (
            <p role="status" className="text-sm text-muted-foreground">
              {C.preparing}
            </p>
          ) : !channel ? (
            <div role="group" aria-label={C.whereToPost} className="space-y-2 text-sm">
              <p>{planned && choice === null ? C.cantPost(channelLabel(planned)) : C.whereToPost}</p>
              <div className="flex flex-wrap gap-2">
                {STUDIO_CHANNELS.map((c) => (
                  <Button key={c.key} type="button" variant="outline" className="h-11" onClick={() => setChoice(c.key)}>
                    {c.label}
                  </Button>
                ))}
                <Button type="button" variant="ghost" className="h-11" onClick={onKeep}>
                  {C.keepShort}
                </Button>
              </div>
            </div>
          ) : !isConnected ? (
            <>
              <p className="text-sm">{C.notConnected(label)}</p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" className="h-11" onClick={() => setConnecting(true)}>
                  {C.connect(label)}
                </Button>
                <Button type="button" variant="outline" className="h-11" onClick={onKeep}>
                  {C.keepShort}
                </Button>
              </div>
              <ConnectTargetDialog
                open={connecting}
                providerName={label}
                onCancel={() => setConnecting(false)}
                onConfirm={() => {
                  setConnecting(false);
                  window.location.href = connectUrl(channel, metaLogin.data ?? {});
                }}
              />
            </>
          ) : ready.isError || (ready.data && !ready.data.version) || tallShape(view.brief.format) ? (
            <div role="alert" className="space-y-2 text-sm">
              <p>{ready.isError ? C.prepareFailed : C.noSize(label)}</p>
              <div className="flex flex-wrap gap-2">
                {ready.isError ? (
                  <Button type="button" variant="outline" className="h-11" onClick={() => void ready.refetch()}>
                    {C.tryAgain}
                  </Button>
                ) : (
                  <Button asChild variant="outline" className="h-11">
                    <Link href={STUDIO_PATHS.creative(view.id)}>{C.chooseSize}</Link>
                  </Button>
                )}
                <Button type="button" variant="ghost" className="h-11" onClick={onKeep}>
                  {C.keepShort}
                </Button>
              </div>
            </div>
          ) : !ready.data ? (
            <p role="status" className="text-sm text-muted-foreground">
              {C.preparing}
            </p>
          ) : (
            <>
              <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-3.5 gap-y-1.5 text-sm">
                <dt className="text-muted-foreground">{C.postTo}</dt>
                <dd>{label}</dd>
                {whenText && (
                  <>
                    <dt className="text-muted-foreground">{C.postWhen}</dt>
                    <dd>{whenText}</dd>
                  </>
                )}
              </dl>
              <label htmlFor="studio-easy-caption" className="block text-sm font-semibold">
                {C.words}
              </label>
              <Textarea
                id="studio-easy-caption"
                rows={5}
                value={text}
                aria-invalid={problem === "too_long"}
                onChange={(e) => {
                  setEdited(e.target.value);
                  setFailure(null);
                }}
              />
              {!zoneState.ready && <ZoneGateNote zone={zoneState} />}
              {picking && timezone && when && (
                <ScheduleTimePicker
                  value={when!}
                  timezone={timezone}
                  onChange={({ date, timezone: tz }) => {
                    setPicked(date);
                    setZone(tz);
                    setFailure(null);
                  }}
                />
              )}
              <div className="flex flex-wrap gap-2">
                <Button type="button" className="h-11" disabled={busy || !zoneState.ready} aria-busy={busy} onClick={() => void approve()}>
                  {busy ? C.scheduling : C.approve}
                </Button>
                <Button type="button" variant="outline" className="h-11" aria-expanded={picking} onClick={() => (picking ? setPicking(false) : openPicker())}>
                  {when ? C.changeTime : C.chooseTime}
                </Button>
                <Button type="button" variant="ghost" className="h-11" onClick={onKeep}>
                  {C.keep}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">{STUDIO_COPY.post.disclosure}</p>
            </>
          )}
          {canMake && channel && connected.data && (
            <Button
              type="button"
              variant="ghost"
              className="h-11"
              disabled={busy}
              onClick={() => {
                setChoice("");
                setFailure(null);
              }}
            >
              {C.elsewhere}
            </Button>
          )}
          {failure && (
            <p role="alert" className="text-sm text-destructive">
              {failure.text}{" "}
              {failure.calendar && (
                <Link href="/dashboard/calendar" className="font-medium underline underline-offset-2">
                  {C.seeCalendar}
                </Link>
              )}
            </p>
          )}
          {canMake && failure?.text === C.scheduleUnsure && ready.data?.version && (
            <Button type="button" variant="outline" className="h-11" disabled={busy} onClick={() => void approve()}>
              {C.tryAgain}
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}
