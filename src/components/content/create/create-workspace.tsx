"use client";

import { useState } from "react";
import { CONNECT_A_CHANNEL } from "@/lib/content-nav";
import Link from "next/link";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ChannelLogo } from "@/components/console/channel-logo";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { bestTimeLine } from "@/lib/scheduler/best-times";
import { isStale, scheduleCount, schedulable, timeProblem, type PageVersion, versionName } from "@/lib/content-create-versions";
import { cn } from "@/lib/utils";
import { ConfirmBox, RetryButton } from "./confirm-box";
import { RepurposePicker } from "./repurpose-picker";
import { VersionPanel } from "./version-panel";
import { DraftsPanel } from "./drafts-panel";
import { useCreateDrafts } from "./use-create-drafts";
import { WriteFor } from "./write-for";
import { useLocale } from "@/hooks/use-locale";
import { WhereCard } from "./where-card";
import { useCreateSession } from "./use-create-session";
import { CHANNEL_KEYS, type ConnectionState } from "@/lib/channel-connection";
import { siteNameOf } from "@/lib/wp-publish";

type Pop = "sch" | "pub" | null;

/**
 * TZONE: when the zone every time here is on was DERIVED (nobody chose it) the page says where it came from and links to where it is chosen:
 * "New York time · from your store · Change". A zone somebody chose (Settings > General, the Shopify app) needs no note.
 */
export function zoneNoteWords(zone: { name: string; source: "chosen" | "store" | "owner" | "country" | null }): string | null {
  if (zone.source === "store") return `${zone.name} · from your store`;
  if (zone.source === "owner") return `${zone.name} · from your account`;
  if (zone.source === "country") return `${zone.name} · from your business country`;
  return null;
}
function ZoneNote({ zone }: { zone: { name: string; source: "chosen" | "store" | "owner" | "country" | null } }) {
  const words = zoneNoteWords(zone);
  if (!words) return null;
  return (
    <p className="text-xs text-muted-foreground" data-testid="create-zone-note">
      {words} · <Link href="/dashboard/settings" className="underline underline-offset-2">Change</Link>
    </p>
  );
}
/** Connected, but a post cannot be sent yet and Connected accounts can fix it. */
const FIXABLE = new Set<ConnectionState>(["needs_page", "needs_instagram", "needs_login_choice", "needs_pages_login", "needs_reconnect"]);
const NOTICE_TONE = { good: "border-success bg-success/10", info: "border-state-info bg-state-info/10", warn: "border-warning bg-warning/10" } as const;

/** The first six words of a draft's first line, with an ellipsis ONLY when more words were cut. */
export function continueWords(title: string | null | undefined): string {
  const words = (title ?? "").split(/\s+/).filter(Boolean);
  if (words.length === 0) return "Untitled post";
  return words.length > 6 ? `${words.slice(0, 6).join(" ")}…` : words.join(" ");
}

export function CreateWorkspace({ seedText, seedPhoto, seedLabel, batchParam, onBatch, channel, ideaId, draftsOpen = false, onDrafts }: { seedText: string; /** `?idea=`: the content idea this post is written for. */ ideaId?: string | null; seedPhoto?: string | null; seedLabel?: string | undefined; batchParam: string | null; onBatch: (id: string | null, opts?: { keepDrafts?: boolean }) => void; channel?: string | null; /** The Drafts list is open (`?drafts=1`: the Needs your OK tile links there). */ draftsOpen?: boolean; onDrafts?: (open: boolean) => void }) {
  const s = useCreateSession({ seedText, seedPhoto, batchParam, onBatch, channel, ideaId });
  const { formatRelativeTime } = useLocale();
  // the count on the Drafts button is the list's own first page (Everyone), the same number Needs your OK's tile shows
  const draftList = useCreateDrafts(false);
  const [active, setActive] = useState<string>("original");
  const [pop, setPop] = useState<Pop>(null);
  const [preset, setPreset] = useState<string[]>([]);
  const tz = s.zone.id; // every time on this page is on the business's own zone (Settings > General; else its store's or owner's, said below; else UTC, by name)
  const best = s.best; // the session reads it once for every channel: it also pre-fills each version's time

  // ★No time is made on a guessed zone: when the team's zone cannot be read, nothing here can schedule or publish, and the page says so
  if (s.zone.state === "failed") return <ErrorState what="your team's time zone" reason="Create needs it to send a post at the right time." onRetry={s.zone.retry} />;
  if (s.zone.state === "unset") return <EmptyState title="Choose your business time zone" text="Create schedules and posts on your business time zone, and yours is not set yet." action={<Link href="/dashboard/settings" className="underline underline-offset-2">Choose it in Settings</Link>} />;
  if (s.zone.state === "no-business") return <EmptyState title="Choose a business" text="Create writes and schedules posts for one business. Pick one to start." />;
  if (draftsOpen) {
    return (
      <div className="space-y-4">
        <DraftsPanel
          onOpen={(id) => { setActive("original"); s.openDraft(id); }}
          onNew={() => { s.startNew(); setActive("original"); }}
          onBack={() => onDrafts?.(false)}
          unsaved={s.unsaved}
          busy={s.busy !== "idle"}
          onSaveDraft={() => s.saveDraft({ address: false })}
          onDeleted={(id) => { if (id === s.batchId || id === batchParam) s.startNew({ keepDrafts: true }); }}
        />
      </div>
    );
  }

  if (s.loadError) return <ErrorState what="this draft" reason={s.loadError.message} onRetry={s.loadError.retry} />;
  if (s.loading || s.integrationsPending) return <LoadingState shape="list" label="Loading Create" />;
  if (s.integrationsError) return <ErrorState what="your channels" reason="Create needs to know which channels are connected." />;
  if (s.connected.length === 0) {
    // A channel that is connected but cannot post yet (a Page to choose, an Instagram account to link, a login to pick or renew) is a thing to fix, not a thing to connect.
    const fixable = s.connections ? CHANNEL_KEYS.filter((c) => FIXABLE.has(s.connections![c].state)) : [];
    if (fixable.length > 0) {
      return (
        <EmptyState
          title="Finish setting up a channel to post"
          text={`${fixable.map((c) => `${versionName(c)}: ${s.connections![c].words}`).join(". ")}. Fix it on Connected accounts and come back; your text is not lost.`}
          action={<Button asChild><Link href={CONNECT_A_CHANNEL}>Open Connected accounts</Link></Button>}
        />
      );
    }
    return (
      <EmptyState
        title="Connect a channel to post"
        text="Create posts to LinkedIn, Instagram, Facebook, X or Threads. Connect one and come back; your text is not lost."
        action={<Button asChild><Link href={CONNECT_A_CHANNEL}>Connect a channel</Link></Button>}
      />
    );
  }

  const tabId = (v: PageVersion) => (v.original ? "original" : v.platform);
  const current = active === "repurpose" ? null : (s.all.find((v) => tabId(v) === active) ?? s.original);
  // an article is sent only to a site that is connected (otherwise its way on is Needs your OK on its own tab)
  const targets = schedulable(s.all).filter((v) => (v.original ? s.text.trim() !== "" : true) && (!v.blog || s.blogConnected.includes(v.platform)));
  const now = new Date();
  // ★A time nobody can see is never used: a WordPress article is scheduled from here only with a date chosen on its tab (an older plugin's tab has none)
  const toSchedule = targets.filter((v) => v.platform !== "wordpress" || !v.blog || (!!v.timeTouched && s.wp.data?.state !== "old_plugin"));
  const undated = targets.filter((v) => !toSchedule.includes(v)).map((v) => ({ v, why: s.wp.data?.state === "old_plugin" ? "Update the Peakhour.ai plugin to use these settings." : "Choose a date for it in its settings first." }));
  const siteOf = (v: PageVersion) => (v.platform === "wordpress" && s.wp.data ? siteNameOf(s.wp.data) || versionName(v.platform) : versionName(v.platform));
  const schProblem = (v: PageVersion) => s.problems(v)[0] ?? timeProblem(v.time, now, s.zone.id);
  const pubProblem = (v: PageVersion) => s.problems(v)[0] ?? null;
  // a rewrite still running holds Schedule and Post: words that land after a send would be words that never went out
  const busy = s.busy !== "idle" || s.viewerNote !== null || s.rewriting.length > 0;
  const hasLinkedIn = s.all.some((v) => v.platform === "linkedin");

  const openRepurpose = (channels: string[] = []) => {
    setPreset(channels);
    setActive("repurpose");
  };

  return (
    <div className="space-y-4">
      {seedLabel && <p className="text-sm text-muted-foreground">Started from {seedLabel}.</p>}
      {s.viewerNote && <p role="status" className="text-sm text-muted-foreground">{s.viewerNote}</p>}
      {s.continueDraft && (
        <p role="status" className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
          Continue{" "}
          <button type="button" className="text-foreground underline underline-offset-4" onClick={() => s.adoptDraft(s.continueDraft!.id)}>“{continueWords(s.continueDraft.title)}”</button>
          {s.continueDraft.updatedAt ? <>{" "}· saved {formatRelativeTime(s.continueDraft.updatedAt)}</> : null}{" "}·{" "}
          <button type="button" className="text-foreground underline underline-offset-4" onClick={() => onDrafts?.(true)}>All drafts</button>
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2" role="toolbar" aria-label="Post actions">
        <Button variant="outline" disabled={s.busy !== "idle" || s.rewriting.length > 0} onClick={() => onDrafts?.(true)}>Drafts{draftList.counts ? <span className="ml-1.5 tabular-nums text-muted-foreground">{draftList.counts.all}</span> : null}</Button>
        <Button variant="outline" disabled={busy || !s.text.trim()} onClick={() => void s.saveDraft()}>Save draft</Button>
        <Button variant="outline" disabled={busy || !s.text.trim()} onClick={() => openRepurpose()}>Repurpose</Button>
        <div className="ml-auto flex flex-wrap gap-2">
          <Popover open={pop === "sch"} onOpenChange={(o) => setPop(o ? "sch" : null)}>
            <PopoverTrigger asChild>
              <Button variant="outline" disabled={busy || targets.length === 0}>{s.busy === "scheduling" ? "Scheduling" : scheduleCount(toSchedule.length)}</Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-80">
              <ConfirmBox kind="sch" targets={toSchedule} problem={schProblem} leftOut={undated} siteOf={siteOf} xPeaks={s.xPeaks} busy={busy} onConfirm={(sending) => { setPop(null); void s.schedule(sending.map((v) => v.platform)); }} />
            </PopoverContent>
          </Popover>
          <Popover open={pop === "pub"} onOpenChange={(o) => setPop(o ? "pub" : null)}>
            <PopoverTrigger asChild>
              <Button disabled={busy || targets.length === 0}>{s.busy === "publishing" ? "Publishing" : "Publish now"}</Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-80">
              <ConfirmBox kind="pub" targets={targets} problem={pubProblem} siteOf={siteOf} xPeaks={s.xPeaks} busy={busy} onConfirm={(sending) => { setPop(null); void s.publish(sending.map((v) => v.platform)); }} />
            </PopoverContent>
          </Popover>
        </div>
      </div>

      {s.notice && (
        <div role="status" className={cn("flex flex-wrap items-center gap-2 rounded-lg border px-3.5 py-2.5 text-sm", NOTICE_TONE[s.notice.tone])}>
          <span className="min-w-0 flex-1"><strong className="font-semibold">{s.notice.bold}</strong> {s.notice.rest}</span>
          {s.notice.reload && <Button size="sm" variant="outline" disabled={busy} onClick={() => void s.reload()}>Load them again</Button>}
          {s.notice.reconnect && <Button size="sm" variant="outline" asChild><Link href={CONNECT_A_CHANNEL}>Open Connected accounts</Link></Button>}
          {s.notice.retry?.map((p) => {
            const v = s.all.find((x) => x.platform === p);
            return v ? <RetryButton key={p} s={s} v={v} /> : <Button key={p} size="sm" variant="outline" disabled={busy} onClick={() => void s.retry(p)}>Try {versionName(p)} again</Button>;
          })}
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
          <Button size="sm" variant="outline" asChild><Link href={CONNECT_A_CHANNEL}>Open Connected accounts</Link></Button>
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
          <div role="tablist" aria-label="Versions" className="flex gap-1 overflow-x-auto overflow-y-hidden border-b">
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

          <ZoneNote zone={s.zone} />
          {active === "repurpose" ? (
            <RepurposePicker s={s} preset={preset} onDone={(first) => setActive(first ?? "original")} />
          ) : current ? (
            <>
              {current.original && <WriteFor s={s} />}
              <VersionPanel key={current.platform} s={s} v={current} bestTime={bestTimeLine(best[current.platform], tz, new Date(), true)} />
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Write the post to begin.</p>
          )}
        </div>
        <WhereCard s={s} onAdd={(c) => openRepurpose([c])} onOpen={(p) => setActive(s.all.find((v) => v.platform === p)?.original ? "original" : p)} />
      </div>
    </div>
  );
}
