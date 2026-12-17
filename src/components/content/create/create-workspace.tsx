"use client";

import { useState } from "react";
import Link from "next/link";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ChannelLogo } from "@/components/console/channel-logo";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { bestTimeLine } from "@/lib/scheduler/best-times";
import { detectTimezone } from "@/lib/scheduler/format";
import { useBestTimes } from "@/components/scheduler/use-best-times";
import { isStale, popFootnote, popTitle, scheduleCount, schedulable, timeProblem, xPriceKnown, type PageVersion, versionName } from "@/lib/content-create-versions";
import { cn } from "@/lib/utils";
import { RepurposePicker } from "./repurpose-picker";
import { VersionPanel } from "./version-panel";
import { WhereCard } from "./where-card";
import { useCreateSession } from "./use-create-session";

type Pop = "sch" | "pub" | null;
const NOTICE_TONE = { good: "border-success bg-success/10", info: "border-state-info bg-state-info/10", warn: "border-warning bg-warning/10" } as const;

/** The small box under Schedule or Publish now: only when pressed, only the versions not yet scheduled, each with its time, and what it costs. */
function ConfirmBox({ kind, targets, problem, xPeaks, busy, onConfirm }: { kind: "sch" | "pub"; targets: PageVersion[]; problem: (v: PageVersion) => string | null; xPeaks: number | null | undefined; busy: boolean; onConfirm: () => void }) {
  const bad = targets.map((v) => ({ v, why: problem(v) })).filter((x) => x.why);
  const hasX = targets.some((v) => v.platform === "x");
  return (
    <div className="space-y-3">
      <h3 className="text-sm font-semibold">{popTitle(kind, targets.length)}</h3>
      <ul className="space-y-1.5 text-sm">
        {targets.map((v) => (
          <li key={v.platform} className="flex items-center gap-2">
            <ChannelLogo channel={v.platform} size={14} />
            <span className="flex-1">{versionName(v.platform)}</span>
            {kind === "sch" && <span className="text-xs text-muted-foreground">{v.time.replace("T", " ")}</span>}
          </li>
        ))}
      </ul>
      {bad.map(({ v, why }) => <p key={v.platform} role="alert" className="text-xs text-destructive-on-tint">{versionName(v.platform)}: {why}</p>)}
      <p className="text-xs text-muted-foreground">{popFootnote(kind, xPeaks, hasX)}</p>
      <Button size="sm" disabled={busy || bad.length > 0 || targets.length === 0 || !xPriceKnown(xPeaks, hasX)} onClick={onConfirm}>
        {kind === "sch" ? scheduleCount(targets.length) : "Publish now"}
      </Button>
    </div>
  );
}

/** Content > Create: write the post, repurpose it for other channels, and schedule or publish each version. See `use-create-session.ts` for what each press does. */
export function CreateWorkspace({ seedText, seedLabel, batchParam, onBatch }: { seedText: string; seedLabel?: string | undefined; batchParam: string | null; onBatch: (id: string | null) => void }) {
  const s = useCreateSession({ seedText, batchParam, onBatch });
  const [active, setActive] = useState<string>("original");
  const [pop, setPop] = useState<Pop>(null);
  const [preset, setPreset] = useState<string[]>([]);
  const tz = detectTimezone();
  const best = useBestTimes(s.all.map((v) => v.platform));

  if (s.loadError) return <ErrorState what="this draft" reason={s.loadError.message} onRetry={s.loadError.retry} />;
  if (s.loading || s.integrationsPending) return <LoadingState shape="list" label="Loading Create" />;
  if (s.integrationsError) return <ErrorState what="your channels" reason="Create needs to know which channels are connected." />;
  if (s.connected.length === 0) {
    return (
      <EmptyState
        title="Connect a channel to post"
        text="Create posts to LinkedIn, Instagram, Facebook, X or Threads. Connect one and come back; your text is not lost."
        action={<Button asChild><Link href="/dashboard/settings/integrations">Connect a channel</Link></Button>}
      />
    );
  }

  const tabId = (v: PageVersion) => (v.original ? "original" : v.platform);
  const current = active === "repurpose" ? null : (s.all.find((v) => tabId(v) === active) ?? s.original);
  // an article is sent only to a site that is connected (otherwise its way on is Needs your OK on its own tab)
  const targets = schedulable(s.all).filter((v) => (v.original ? s.text.trim() !== "" : true) && (!v.blog || s.blogConnected.includes(v.platform)));
  const now = new Date();
  const schProblem = (v: PageVersion) => s.problems(v)[0] ?? timeProblem(v.time, now);
  const pubProblem = (v: PageVersion) => s.problems(v)[0] ?? null;
  const busy = s.busy !== "idle";
  const hasLinkedIn = s.all.some((v) => v.platform === "linkedin");

  const openRepurpose = (channels: string[] = []) => {
    setPreset(channels);
    setActive("repurpose");
  };

  return (
    <div className="space-y-4">
      {seedLabel && <p className="text-sm text-muted-foreground">Started from {seedLabel}.</p>}
      {s.continueDraft && (
        <p role="status" className="rounded-lg border bg-card px-3.5 py-2.5 text-sm">
          You have a draft with {s.continueDraft.versions} version{s.continueDraft.versions === 1 ? "" : "s"}.{" "}
          <button type="button" className="font-medium underline underline-offset-4" onClick={() => s.adoptDraft(s.continueDraft!.id)}>Continue your draft</button>
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2" role="toolbar" aria-label="Post actions">
        <Button variant="outline" disabled={busy || !s.text.trim()} onClick={() => void s.saveDraft()}>Save draft</Button>
        <Button variant="outline" disabled={busy || !s.text.trim()} onClick={() => openRepurpose()}>Repurpose</Button>
        <div className="ml-auto flex flex-wrap gap-2">
          <Popover open={pop === "sch"} onOpenChange={(o) => setPop(o ? "sch" : null)}>
            <PopoverTrigger asChild>
              <Button variant="outline" disabled={busy || targets.length === 0}>{s.busy === "scheduling" ? "Scheduling" : scheduleCount(targets.length)}</Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-80">
              <ConfirmBox kind="sch" targets={targets} problem={schProblem} xPeaks={s.xPeaks} busy={busy} onConfirm={() => { setPop(null); void s.schedule(targets.map((v) => v.platform)); }} />
            </PopoverContent>
          </Popover>
          <Popover open={pop === "pub"} onOpenChange={(o) => setPop(o ? "pub" : null)}>
            <PopoverTrigger asChild>
              <Button disabled={busy || targets.length === 0}>{s.busy === "publishing" ? "Publishing" : "Publish now"}</Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-80">
              <ConfirmBox kind="pub" targets={targets} problem={pubProblem} xPeaks={s.xPeaks} busy={busy} onConfirm={() => { setPop(null); void s.publish(targets.map((v) => v.platform)); }} />
            </PopoverContent>
          </Popover>
        </div>
      </div>

      {s.notice && (
        <div role="status" className={cn("flex flex-wrap items-center gap-2 rounded-lg border px-3.5 py-2.5 text-sm", NOTICE_TONE[s.notice.tone])}>
          <span className="min-w-0 flex-1"><strong className="font-semibold">{s.notice.bold}</strong> {s.notice.rest}</span>
          {s.notice.reload && <Button size="sm" variant="outline" disabled={busy} onClick={() => void s.reload()}>Load them again</Button>}
          {s.notice.reconnect && <Button size="sm" variant="outline" asChild><Link href="/dashboard/settings/integrations">Open Connected accounts</Link></Button>}
          {s.notice.retry?.map((p) => (
            <Button key={p} size="sm" variant="outline" disabled={busy} onClick={() => void s.retry(p)}>Try {versionName(p)} again</Button>
          ))}
          <Button size="icon" variant="ghost" className="size-7" aria-label="Dismiss" onClick={s.dismissNotice}><X className="size-4" aria-hidden /></Button>
        </div>
      )}

      {s.all.length > 0 && s.all.every((v) => v.state === "published") && (
        <p role="status" className="flex flex-wrap items-center gap-2 text-sm">
          Everything is published.
          <Button size="sm" variant="outline" onClick={() => { s.startNew(); setActive("original"); }}>Write another post</Button>
        </p>
      )}

      {s.linkedin.failed && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-warning bg-warning/10 px-3.5 py-2.5 text-sm">
          <span className="min-w-0 flex-1"><strong className="font-semibold">We could not read your LinkedIn account.</strong> LinkedIn cannot be posted to until we can.</span>
          <Button size="sm" variant="outline" onClick={s.linkedin.retry}>Try again</Button>
          <Button size="sm" variant="outline" asChild><Link href="/dashboard/settings/integrations">Open Connected accounts</Link></Button>
        </div>
      )}

      {hasLinkedIn && s.linkedin.options.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label htmlFor="li-author" className="font-medium">LinkedIn posts as</label>
          <select id="li-author" value={s.linkedin.active ?? ""} onChange={(e) => s.linkedin.set(e.target.value)} className="h-9 rounded-md border bg-background px-2">
            {s.linkedin.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="min-w-0 space-y-4">
          <div role="tablist" aria-label="Versions" className="flex gap-1 overflow-x-auto border-b">
            {s.all.map((v) => {
              const id = tabId(v);
              const on = active === id || (active === "original" && v.original);
              const stale = !v.original && isStale(v, s.curHash);
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => setActive(id)}
                  className={cn("-mb-px inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-sm", on ? "border-foreground font-semibold" : "border-transparent text-muted-foreground hover:text-foreground")}
                >
                  <ChannelLogo channel={v.platform} size={14} />
                  {v.original ? `${versionName(v.platform)} (original)` : versionName(v.platform)}
                  {stale && <span role="img" aria-label="Written from an older original" className="size-2 rounded-full bg-warning" />}
                </button>
              );
            })}
            <button
              type="button"
              role="tab"
              aria-selected={active === "repurpose"}
              onClick={() => openRepurpose()}
              disabled={!s.text.trim()}
              className={cn("-mb-px inline-flex shrink-0 items-center gap-1 border-b-2 px-3 py-2 text-sm disabled:opacity-50", active === "repurpose" ? "border-foreground font-semibold" : "border-transparent text-muted-foreground hover:text-foreground")}
            >
              <Plus className="size-3.5" aria-hidden /> Repurpose
            </button>
          </div>

          {active === "repurpose" ? (
            <RepurposePicker s={s} preset={preset} onDone={(first) => setActive(first ?? "original")} />
          ) : current ? (
            <VersionPanel key={current.platform} s={s} v={current} bestTime={bestTimeLine(best[current.platform], tz)} />
          ) : (
            <p className="text-sm text-muted-foreground">Write the post to begin.</p>
          )}
        </div>
        <WhereCard s={s} onAdd={(c) => openRepurpose([c])} onOpen={(p) => setActive(s.all.find((v) => v.platform === p)?.original ? "original" : p)} />
      </div>
    </div>
  );
}
