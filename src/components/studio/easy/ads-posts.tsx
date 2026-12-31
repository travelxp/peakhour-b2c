"use client";

import { focusHead } from "@/components/studio/easy/ads-steps";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ConnectTargetDialog } from "@/components/integrations/connect-target-dialog";
import { ScheduleTimePicker } from "@/components/scheduler/schedule-time-picker";
import { ZoneGateNote } from "@/components/shared/zone-gate-note";
import { CARD, Picture, WHEN } from "@/components/studio/easy/easy-start";
import { connectUrl } from "@/components/studio/easy/easy-post";
import { useBusinessZoneState } from "@/hooks/use-business-zone";
import { FLOW_KEYS, useConnectedChannels, useMetaLogin } from "@/hooks/use-studio-flow";
import { ApiError } from "@/lib/api";
import { studioApi, type CreativeView, type FinalRow } from "@/lib/api/creative-studio";
import type { EasyPlan } from "@/lib/api/studio-easy";
import type { CommitPlanRequest } from "@/lib/scheduler/types";
import { sourceTextHash } from "@/lib/scheduler/source-hash";
import { adWords, laterDays, SPREAD_DAYS } from "@/lib/studio-ads";
import type { PostAttempt, PostDrafts } from "@/lib/studio-easy";
import { ADS_COPY as A, EASY_COPY as C } from "@/lib/studio-easy-copy";
import { STUDIO_COPY } from "@/lib/studio-copy";
import { STUDIO_PATHS } from "@/lib/studio-flow";
import { commitPost, preparePost, refused } from "@/lib/studio-post";
import { captionProblem, channelByKey, channelLabel, mediaFor, STUDIO_CHANNELS, tallShape } from "@/lib/studio-publish";
import { formatInBusinessZone } from "@/lib/zoned-format";

/** What one row ended as. `failed` keeps its row open to be tried again, and alone. */
type Row = { state: "done"; when: string; channel: string; posted?: true; earlier?: string } | { state: "failed"; text: string; calendar: boolean; retry: boolean };

export interface AdsScheduled {
  channel: string;
  /** When each goes (or went), as shown, in the order of the rows. */
  whens: string[];
}

/**
 * Several ads, each its own post on its own day. ★Each is scheduled by itself, under its own key (`commitPost`): one that fails leaves the others scheduled, is named,
 * and is tried again without sending any of them twice.
 */
export function AdsPosts({
  view,
  finals,
  plan,
  thing,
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
  finals: FinalRow[];
  plan: EasyPlan;
  thing: string;
  canMake: boolean;
  saved: Record<string, PostAttempt>;
  onSaved: (finalId: string, post: PostAttempt) => void;
  /** What was set here before, and where it is kept. */
  draft: PostDrafts;
  onDraft: (p: Partial<PostDrafts>) => void;
  onScheduled: (done: AdsScheduled) => void;
  onKeep: () => void;
  /** Reached by a step: the heading takes the focus. */
  focus?: boolean;
}) {
  const qc = useQueryClient();
  const connected = useConnectedChannels();
  const metaLogin = useMetaLogin();
  const [dropped, setDropped] = useState<ReadonlySet<string>>(() => new Set(draft.dropped));
  const rows = finals.filter((f) => !dropped.has(f.id));
  const posts = useRef<Record<string, PostAttempt>>({ ...saved });
  // An earlier schedule nothing was heard back from says where it was going.
  const [choice, setChoice] = useState<string | null>(() => finals.map((f) => saved[f.id]?.bodies[0]?.body.channels[0]!.channel).find(Boolean) ?? draft.channel ?? null);
  const planned = plan.channel?.key;
  const channel = choice ?? (planned && channelByKey(planned) ? planned : "");
  const label = channel ? channelLabel(channel) : "";
  const isConnected = (connected.data ?? []).includes(channel);
  const preview = (f: FinalRow) => view.previews.find((p) => p.id === f.previewId);
  const can = canMake && !!channel && isConnected && !tallShape(view.brief.format);

  const ready = useQueries({
    queries: rows.map((f) => ({
      queryKey: ["studio-easy-post", view.id, f.id, channel],
      queryFn: () => preparePost(view, f.id, channel),
      enabled: can,
      retry: false,
      staleTime: Infinity,
      gcTime: 0,
      refetchOnWindowFocus: false,
    })),
  });

  const zoneState = useBusinessZoneState();
  const suggested = useMemo(() => {
    const d = plan.suggestedAt ? new Date(plan.suggestedAt) : null;
    return d && !hasPassed(d) ? d : null;
  }, [plan.suggestedAt]);
  const [times, setTimes] = useState<Record<string, { date: Date; timezone?: string }>>(draft.times);
  const [picking, setPicking] = useState<string | null>(null);
  const [edited, setEdited] = useState<Record<string, string>>(draft.text);
  useEffect(() => onDraft({ channel: choice, text: edited, times, dropped: [...dropped] }), [onDraft, choice, edited, times, dropped]);
  const [result, setResult] = useState<Record<string, Row>>(() =>
    Object.fromEntries(finals.filter((f) => (saved[f.id]?.bodies.length ?? 0) > 0).map((f) => [f.id, { state: "failed", text: C.scheduleUnsure, calendar: true, retry: true } satisfies Row])),
  );
  const [busy, setBusy] = useState(false);
  const pressing = useRef(false);
  const [connecting, setConnecting] = useState(false);

  const zoneOf = (f: FinalRow) => times[f.id]?.timezone ?? zoneState.zone;
  // Spread over days from the first row's time: the suggested one, or the one the merchant chose for it.
  const base = (rows[0] && times[rows[0].id]?.date) ?? suggested;
  const whenOf = (f: FinalRow, i: number) => times[f.id]?.date ?? (base && zoneState.zone ? laterDays(base, i * SPREAD_DAYS, zoneState.zone) : null);
  const textOf = (f: FinalRow, i: number) => edited[f.id] ?? (ready[i]?.data?.caption || adWords(preview(f)));
  const openPicker = (f: FinalRow, i: number) => {
    setTimes((t) => (t[f.id] ? t : { ...t, [f.id]: { date: whenOf(f, i) ?? new Date(Date.now() + (i * SPREAD_DAYS * 24 + 1) * 3_600_000) } }));
    setPicking(f.id);
  };
  const open = rows.filter((f) => result[f.id]?.state !== "done");

  /** What stops a row from being sent, said on that row. */
  const stops = (f: FinalRow, i: number): Row | null => {
    const when = whenOf(f, i);
    if (!when || hasPassed(when)) return { state: "failed", text: C.pickTime, calendar: false, retry: false };
    const problem = captionProblem(textOf(f, i), channel);
    if (problem) return { state: "failed", text: problem === "required" ? STUDIO_COPY.post.captionRequired : STUDIO_COPY.post.captionTooLong(label, channelByKey(channel)!.captionMax), calendar: false, retry: false };
    return null;
  };

  const send = async (f: FinalRow, i: number): Promise<Row | null> => {
    const version = ready[i]?.data?.version;
    const when = whenOf(f, i);
    const timezone = zoneOf(f);
    if (!version || !when || !timezone) return null;
    const p = preview(f);
    const text = textOf(f, i).trim();
    const body: CommitPlanRequest = {
      title: (plan.title || p?.ad?.headline || A.ad(i + 1)).slice(0, 120),
      source: { sourceType: "ad_hoc", sourceTextHash: sourceTextHash(`${view.id}|${version.id}|${channel}:${text}`) },
      channels: [{ channel: channel as CommitPlanRequest["channels"][number]["channel"], payload: { text, mediaUrls: mediaFor(channel, [version], ready[i]!.data!.media) } }],
      staggerStrategy: "synchronized",
      canonicalScheduledAtUtc: when.toISOString(),
      timezone,
      meta: { studio: { creativeId: view.id, finalId: f.id, versionId: version.id } },
    };
    try {
      const { went, end } = await commitPost({
        finalId: f.id,
        next: { body, versionId: version.id },
        read: () => posts.current[f.id] ?? { finalId: f.id, attempt: 0, bodies: [] },
        keep: (post) => {
          posts.current[f.id] = post;
          onSaved(f.id, post);
        },
      });
      if (end !== "scheduled" && end !== "published") return { state: "failed", text: C.didNotGo[end], calendar: true, retry: true };
      if (went.versionId) await studioApi.confirmHandoff(view.id, [went.versionId], end).catch(() => undefined);
      const same = went.text === text && went.channel === channel && new Date(went.at).getTime() === when.getTime();
      return {
        state: "done",
        when: formatInBusinessZone(went.at, undefined, WHEN, went.timezone),
        channel: channelLabel(went.channel),
        ...(end === "published" ? { posted: true as const } : same ? {} : { earlier: went.text }),
      };
    } catch (e) {
      if (refused(e) && !(e instanceof ApiError && e.status === 409)) return { state: "failed", text: (e as ApiError).message, calendar: false, retry: true };
      return { state: "failed", text: C.scheduleUnsure, calendar: true, retry: true };
    }
  };

  /** `only`: one row tried again. Otherwise every row not yet scheduled. */
  const approve = async (only?: string) => {
    if (pressing.current) return;
    const todo = rows.map((f, i) => [f, i] as const).filter(([f]) => result[f.id]?.state !== "done" && (!only || f.id === only));
    // Nothing is sent while one of them cannot be: the merchant approved them together.
    const blocked = todo.flatMap(([f, i]) => {
      const stop = stops(f, i);
      return stop ? [[f, i, stop] as const] : [];
    });
    if (blocked.length > 0) {
      setResult((r) => ({ ...r, ...Object.fromEntries(blocked.map(([f, , s]) => [f.id, s])) }));
      const [f, i] = blocked[0]!;
      if (!whenOf(f, i) || hasPassed(whenOf(f, i)!)) openPicker(f, i);
      return;
    }
    pressing.current = true;
    setBusy(true);
    setPicking(null);
    const all = { ...result };
    for (const [f, i] of todo) {
      const row = await send(f, i);
      if (!row) continue;
      all[f.id] = row;
      setResult((r) => ({ ...r, [f.id]: row }));
    }
    pressing.current = false;
    setBusy(false);
    void qc.invalidateQueries({ queryKey: ["scheduler:items"] });
    const done = rows.map((f) => all[f.id]).filter((r): r is Extract<Row, { state: "done" }> => r?.state === "done");
    // The page moves on only when every one is scheduled as asked; anything else stays here to be read.
    if (done.length === rows.length && !done.some((r) => r.earlier !== undefined)) {
      void qc.invalidateQueries({ queryKey: [FLOW_KEYS.creative] });
      onScheduled({ channel: done[0]!.channel, whens: done.map((r) => r.when) });
    }
  };

  const failed = open.filter((f) => result[f.id]?.state === "failed" && (result[f.id] as { retry: boolean }).retry).length;
  const readyAll = rows.every((f, i) => result[f.id]?.state === "done" || !!ready[i]?.data?.version);
  const many = rows.length > 1;

  return (
    <section className={CARD} aria-labelledby="studio-easy-post" data-slot="studio-ads-posts">
      <h2 id="studio-easy-post" ref={focus ? focusHead : undefined} tabIndex={-1} className="font-display text-xl font-semibold outline-none">
        {many ? A.postMany(rows.length) : A.postOne}
      </h2>
      {!canMake ? (
        <p className="text-sm font-semibold">{A.askEditor}</p>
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
              {A.keepMany}
            </Button>
          </div>
        </div>
      ) : !isConnected ? (
        <div className="space-y-2">
          <p className="text-sm">{C.notConnected(label)}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" className="h-11" onClick={() => setConnecting(true)}>
              {C.connect(label)}
            </Button>
            <Button type="button" variant="outline" className="h-11" onClick={onKeep}>
              {A.keepMany}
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
        </div>
      ) : (
        <>
          {!zoneState.ready && <ZoneGateNote zone={zoneState} />}
          <ul className="list-none space-y-4 p-0">
            {rows.map((f, i) => (
              <AdRow
                key={f.id}
                view={view}
                final={f}
                alt={STUDIO_COPY.final.alt(preview(f)?.ad?.headline ?? "", plan.products[0]?.title ?? "")}
                fallback={preview(f)?.imageUrl ?? preview(f)?.thumbUrl ?? null}
                prepared={ready[i]}
                label={label}
                when={whenOf(f, i)}
                zone={zoneOf(f)}
                text={textOf(f, i)}
                tooLong={captionProblem(textOf(f, i), channel) === "too_long"}
                result={result[f.id]}
                picking={picking === f.id}
                busy={busy}
                onText={(t) => {
                  setEdited((e) => ({ ...e, [f.id]: t }));
                  setResult((r) => without(r, f.id));
                }}
                onPick={() => (picking === f.id ? setPicking(null) : openPicker(f, i))}
                onTime={(date, timezone) => {
                  setTimes((t) => ({ ...t, [f.id]: { date, timezone } }));
                  setResult((r) => without(r, f.id));
                }}
                onRetry={() => void approve(f.id)}
                onDrop={many && result[f.id]?.state !== "done" ? () => setDropped((d) => new Set(d).add(f.id)) : undefined}
              />
            ))}
          </ul>
          {failed > 0 && open.length < rows.length && (
            <p role="alert" className="text-sm text-destructive">
              {A.someFailed(failed)}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {open.length > 0 && (
              <Button type="button" className="h-11" disabled={busy || !zoneState.ready || !readyAll} aria-busy={busy} onClick={() => void approve()}>
                {busy ? C.scheduling : A.approveMany(open.length)}
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              className="h-11"
              disabled={busy}
              onClick={() => {
                // Some are scheduled already: they stay scheduled, and that is what the next screen says.
                const done = rows.map((f) => result[f.id]).filter((r): r is Extract<Row, { state: "done" }> => r?.state === "done");
                void qc.invalidateQueries({ queryKey: [FLOW_KEYS.creative] });
                if (done.length > 0) onScheduled({ channel: done[0]!.channel, whens: done.map((r) => r.when) });
                else onKeep();
              }}
            >
              {many ? A.keepMany : C.keep}
            </Button>
            <Button type="button" variant="ghost" className="h-11" disabled={busy} onClick={() => setChoice("")}>
              {C.elsewhere}
            </Button>
          </div>
          {many && <p className="text-sm text-muted-foreground">{A.spread(thing)}</p>}
          <p className="text-xs text-muted-foreground">{STUDIO_COPY.post.disclosure}</p>
        </>
      )}
    </section>
  );
}

/** Asked at a press, never while drawing. */
const hasPassed = (d: Date): boolean => d.getTime() <= Date.now();

const without = <T,>(r: Record<string, T>, key: string): Record<string, T> => Object.fromEntries(Object.entries(r).filter(([k]) => k !== key));

function AdRow(p: {
  view: CreativeView;
  final: FinalRow;
  alt: string;
  fallback: string | null;
  prepared: { data?: Awaited<ReturnType<typeof preparePost>>; isError: boolean; refetch: () => unknown } | undefined;
  label: string;
  when: Date | null;
  zone: string | null;
  text: string;
  tooLong: boolean;
  result?: Row;
  picking: boolean;
  busy: boolean;
  onText: (t: string) => void;
  onPick: () => void;
  onTime: (date: Date, timezone: string) => void;
  onRetry: () => void;
  onDrop?: () => void;
}) {
  const picture = useQuery({ queryKey: ["studio-final", p.view.id, p.final.id], queryFn: () => studioApi.finalView(p.view.id, p.final.id), staleTime: 4 * 60 * 1000, retry: false });
  const done = p.result?.state === "done" ? p.result : undefined;
  const data = p.prepared?.data;
  const whenText = p.when ? formatInBusinessZone(p.when, undefined, WHEN, p.zone ?? undefined) : "";
  const id = `studio-ads-words-${p.final.id}`;
  return (
    <li className="grid grid-cols-[96px_minmax(0,1fr)] items-start gap-4 border-t pt-3.5 md:grid-cols-[150px_minmax(0,1fr)]" data-final={p.final.id}>
      <Picture src={data?.media[0]?.url ?? picture.data?.imageUrl ?? p.fallback} alt={p.alt} className="aspect-[4/5]" />
      <div className="min-w-0 space-y-2.5">
        {done ? (
          <>
            <p role="status" className="text-sm font-semibold">
              {done.posted ? A.rowPosted : A.rowDone(done.when)}
            </p>
            {done.earlier !== undefined && (
              <>
                <p className="text-sm">{C.earlierText(done.channel)}</p>
                <blockquote className="whitespace-pre-wrap rounded-lg border bg-muted p-3 text-sm">{done.earlier}</blockquote>
              </>
            )}
          </>
        ) : p.prepared?.isError || (data && !data.version) || tallShape(p.view.brief.format) ? (
          <div role="alert" className="space-y-2 text-sm">
            <p>{p.prepared?.isError ? C.prepareFailed : C.noSize(p.label)}</p>
            {p.prepared?.isError ? (
              <Button type="button" variant="outline" className="h-11" onClick={() => void p.prepared!.refetch()}>
                {C.tryAgain}
              </Button>
            ) : (
              <Button asChild variant="outline" className="h-11">
                <Link href={STUDIO_PATHS.creative(p.view.id)}>{C.chooseSize}</Link>
              </Button>
            )}
          </div>
        ) : !data ? (
          <p role="status" className="text-sm text-muted-foreground">
            {C.preparing}
          </p>
        ) : (
          <>
            <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-3.5 gap-y-1.5 text-sm">
              <dt className="text-muted-foreground">{C.postTo}</dt>
              <dd>{p.label}</dd>
              {whenText && (
                <>
                  <dt className="text-muted-foreground">{C.postWhen}</dt>
                  <dd>{whenText}</dd>
                </>
              )}
            </dl>
            <label htmlFor={id} className="block text-sm font-semibold">
              {C.words}
            </label>
            <Textarea id={id} className="min-h-24" value={p.text} aria-invalid={p.tooLong} disabled={p.busy} onChange={(e) => p.onText(e.target.value)} />
            {p.picking && p.zone && p.when && <ScheduleTimePicker value={p.when} timezone={p.zone} onChange={({ date, timezone }) => p.onTime(date, timezone)} />}
          </>
        )}
        {!done && (
          <div className="flex flex-wrap gap-2">
            {data?.version && (
              <Button type="button" variant="outline" className="h-11" aria-expanded={p.picking} disabled={p.busy} onClick={p.onPick}>
                {p.when ? C.changeTime : C.chooseTime}
              </Button>
            )}
            {p.onDrop && (
              <Button type="button" variant="ghost" className="h-11" disabled={p.busy} onClick={p.onDrop}>
                {A.dontPost}
              </Button>
            )}
          </div>
        )}
        {p.result?.state === "failed" && (
          <div className="space-y-2">
            <p role="alert" className="text-sm text-destructive">
              {p.result.text}{" "}
              {p.result.calendar && (
                <Link href="/dashboard/calendar" className="font-medium underline underline-offset-2">
                  {C.seeCalendar}
                </Link>
              )}
            </p>
            {p.result.retry && data?.version && (
              <Button type="button" variant="outline" className="h-11" disabled={p.busy} onClick={p.onRetry}>
                {C.tryAgain}
              </Button>
            )}
          </div>
        )}
      </div>
    </li>
  );
}
