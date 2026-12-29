"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ConnectTargetDialog } from "@/components/integrations/connect-target-dialog";
import { ScheduleTimePicker } from "@/components/scheduler/schedule-time-picker";
import { ZoneGateNote } from "@/components/shared/zone-gate-note";
import { CARD, Picture, WHEN } from "@/components/studio/easy/easy-start";
import { useBusinessZoneState } from "@/hooks/use-business-zone";
import { FLOW_KEYS, useConnectedChannels } from "@/hooks/use-studio-flow";
import { API_BASE_URL, ApiError } from "@/lib/api";
import { studioApi, type CreativeView, type FinalRow } from "@/lib/api/creative-studio";
import type { EasyPlan } from "@/lib/api/studio-easy";
import { withMetaLoginPurpose } from "@/lib/integrations-meta";
import { scheduler } from "@/lib/scheduler/client";
import { sourceTextHash } from "@/lib/scheduler/source-hash";
import { EASY_COPY as C } from "@/lib/studio-easy-copy";
import { STUDIO_COPY } from "@/lib/studio-copy";
import { STUDIO_PATHS } from "@/lib/studio-flow";
import { captionProblem, channelByKey, channelLabel, mediaFor, readyVersions, sizeRows, tallShape } from "@/lib/studio-publish";
import { formatInBusinessZone } from "@/lib/zoned-format";

const RETURN_TO = "/dashboard/studio";
/** The api's provider slug for each channel Studio posts to (Facebook and Instagram are one Meta login). */
const PROVIDER: Record<string, string> = { facebook: "facebook", instagram: "facebook", linkedin: "linkedin_content", threads: "threads" };

export const connectUrl = (channel: string): string => {
  const provider = PROVIDER[channel] ?? channel;
  return withMetaLoginPurpose(`${API_BASE_URL}/v1/integrations/${provider}/authorize?returnTo=${encodeURIComponent(RETURN_TO)}`, provider === "facebook" ? "content" : undefined);
};

/** Only the api's own "no" proves nothing was planned: a 5xx, a timeout or a lost answer may have been taken. */
const refused = (e: unknown): boolean => e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 408;

/**
 * The finished picture and the act that posts it: the channel's ready size is drawn and saved (free, repeatable), then ONE press commits the plan at the time shown,
 * which is the approval to post in public. A repeat of that press is the same plan (one Idempotency-Key per picture), so a lost answer never posts twice.
 */
export function EasyPost({
  view,
  final,
  plan,
  canMake,
  onScheduled,
  onKeep,
}: {
  view: CreativeView;
  final: FinalRow;
  plan: EasyPlan;
  canMake: boolean;
  onScheduled: (when: string, channel: string) => void;
  onKeep: () => void;
}) {
  const qc = useQueryClient();
  const connected = useConnectedChannels();
  const keys = connected.data ?? [];
  // The plan's channel; with none suggested, the first connected one (Instagram is offered when nothing is connected).
  const channel = plan.channel && channelByKey(plan.channel.key) ? plan.channel.key : (keys[0] ?? "instagram");
  const label = channelLabel(channel);
  const isConnected = keys.includes(channel);
  const headline = view.previews.find((p) => p.id === final.previewId)?.headline ?? "";

  const picture = useQuery({ queryKey: ["studio-final", view.id, final.id], queryFn: () => studioApi.finalView(view.id, final.id), staleTime: 4 * 60 * 1000, retry: false });

  // Free and repeatable: the channel's size that needs nothing more, then its published copy and the caption.
  const ready = useQuery({
    queryKey: ["studio-easy-post", view.id, final.id, channel],
    enabled: canMake && isConnected && !tallShape(view.brief.format),
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const { placements } = await studioApi.placements([channel], view.brief.format, final.id);
      const rows = sizeRows(placements, view.versions.filter((v) => v.finalId === final.id));
      const row = rows.find((r) => r.state === "ready" && r.placement.format === view.brief.format);
      if (!row) return { version: null, media: [], caption: "" };
      const ticked = new Set([row.placement.key]);
      const rendered = row.version ? [] : (await studioApi.renderVersions(view.id, final.id, [row.placement.key])).versions;
      const version = readyVersions(rows, ticked, rendered)[0] ?? null;
      if (!version) return { version: null, media: [], caption: "" };
      const h = await studioApi.handoffOrganic(view.id, [version.id]);
      return { version, media: h.media, caption: h.caption.text };
    },
  });

  const zoneState = useBusinessZoneState();
  const [edited, setEdited] = useState<string | null>(null);
  const text = edited ?? (ready.data?.caption || headline);
  // A suggested time that has passed is no time at all: the merchant chooses one.
  const suggested = useMemo(() => {
    const d = plan.suggestedAt ? new Date(plan.suggestedAt) : null;
    // eslint-disable-next-line react-hooks/purity -- whether the time is still ahead is read when the page is drawn
    return d && d.getTime() > Date.now() ? d : null;
  }, [plan.suggestedAt]);
  const [picked, setPicked] = useState<Date | null>(null);
  const [zone, setZone] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const when = picked ?? suggested;
  const timezone = zone ?? zoneState.zone;
  const whenText = when ? formatInBusinessZone(when, undefined, WHEN, timezone) : "";

  const [busy, setBusy] = useState(false);
  const pressing = useRef(false);
  const attempt = useRef(0);
  const [failure, setFailure] = useState<{ text: string; calendar: boolean } | null>(null);
  const [connecting, setConnecting] = useState(false);
  const problem = captionProblem(text, channel);

  const approve = async () => {
    setFailure(null);
    const version = ready.data?.version;
    if (!version || pressing.current || !timezone) return;
    if (!when || when.getTime() <= Date.now()) {
      setPicking(true);
      setFailure({ text: C.pickTime, calendar: false });
      return;
    }
    if (problem) {
      setFailure({ text: problem === "required" ? STUDIO_COPY.post.captionRequired : STUDIO_COPY.post.captionTooLong(label, channelByKey(channel)!.captionMax), calendar: false });
      return;
    }
    pressing.current = true;
    setBusy(true);
    try {
      await scheduler.commitPlan(
        {
          title: (plan.title || headline).slice(0, 120),
          source: { sourceType: "ad_hoc", sourceTextHash: sourceTextHash(`${view.id}|${version.id}|${channel}:${text.trim()}`) },
          channels: [{ channel, payload: { text: text.trim(), mediaUrls: mediaFor(channel, [version], ready.data!.media) } }],
          staggerStrategy: "synchronized",
          canonicalScheduledAtUtc: when.toISOString(),
          timezone,
        },
        { idempotencyKey: `studio-easy-${final.id}-${attempt.current}` },
      );
      // Recording where it went is a courtesy: its failure never undoes the plan.
      await studioApi.confirmHandoff(view.id, [version.id], "scheduled").catch(() => undefined);
      void qc.invalidateQueries({ queryKey: [FLOW_KEYS.creative] });
      void qc.invalidateQueries({ queryKey: ["scheduler:items"] });
      onScheduled(whenText, label);
    } catch (e) {
      // A refusal planned nothing, so the next press is a new ask; anything else keeps its key, so the next press cannot make a second post.
      if (refused(e) && !(e instanceof ApiError && e.status === 409)) {
        attempt.current += 1;
        setFailure({ text: (e as ApiError).message, calendar: false });
      } else setFailure({ text: C.scheduleUnsure, calendar: true });
    } finally {
      pressing.current = false;
      setBusy(false);
    }
  };

  const url = ready.data?.media[0]?.url ?? picture.data?.imageUrl;
  return (
    <section className={CARD} aria-labelledby="studio-easy-post" data-slot="studio-easy-post">
      <h2 id="studio-easy-post" className="font-display text-xl font-semibold">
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
                  window.location.href = connectUrl(channel);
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
              {picking && timezone && (
                <ScheduleTimePicker
                  value={when ?? new Date(Date.now() + 60 * 60 * 1000)}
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
                <Button type="button" variant="outline" className="h-11" aria-expanded={picking} onClick={() => setPicking((v) => !v)}>
                  {when ? C.changeTime : C.chooseTime}
                </Button>
                <Button type="button" variant="ghost" className="h-11" onClick={onKeep}>
                  {C.keep}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">{STUDIO_COPY.post.disclosure}</p>
            </>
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
        </div>
      </div>
    </section>
  );
}
