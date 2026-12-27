"use client";

import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { RoleFence } from "@/components/role-fence";
import { StatusPill } from "@/components/console/status-pill";
import type { NeedsOkRow, RemoveReason } from "@/hooks/use-needs-ok";
import type { useNeedsOkActions } from "@/hooks/use-needs-ok-actions";
import { REMOVE_REASONS, approveBlock, chosenOf, dayLabel, editInCreate, effectiveAt, whenLabel } from "@/lib/content-needs-ok";
import { ChannelRow } from "./channel-row";
import { fmtNum } from "@/lib/number-format";

type Actions = ReturnType<typeof useNeedsOkActions>;

// below the fold or behind a press: loaded on demand so the first paint of the page carries neither the tabs, the previews nor the menu
const PreviewSection = lazy(() => import("./preview-section"));
const NotNowMenu = lazy(() => import("./not-now-menu"));


const peaksWords = (n: number) => `${fmtNum(n)} ${n === 1 ? "Peak" : "Peaks"}`;

/** "Written by Peakhour on 30 Nov · 40 Peaks, already used. Approving is free." */
export function madeLine(row: NeedsOkRow, zone: string): string {
  const on = row.writtenAt ? ` on ${dayLabel(row.writtenAt, zone).split(" ").slice(1).join(" ")}` : "";
  const peaks = row.peaksSpent ? ` · ${peaksWords(row.peaksSpent)}, already used` : "";
  return `${row.madeBy.label}${on}${peaks}. Approving is free.`;
}

/**
 * The detail beside the list: why it is here, where and when it goes out (each channel's time and Post here), how long it stays useful,
 * exactly what goes out per channel, and the decision. Approve asks once, after it is pressed; Not now names its three outcomes.
 */
export function NeedsOkDetail({ row, zone, now, actions, accountName }: { row: NeedsOkRow; zone: string; now: Date; actions: Actions; accountName: string }) {
  const root = useRef<HTMLDivElement>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [panel, setPanel] = useState<null | "confirm" | "why" | "sendback">(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const chosen = chosenOf(row);
  const [tab, setTab] = useState<string>((chosen[0] ?? row.channels[0])?.channel ?? "");
  const current = row.channels.find((c) => c.channel === tab) ?? row.channels[0];
  const block = approveBlock(row, now);
  const create = editInCreate(row);
  const can = (a: NeedsOkRow["actions"][number]) => row.actions.includes(a);
  const focusNok = (name: string) => requestAnimationFrame(() => root.current?.querySelector<HTMLElement>(`[data-nok="${name}"]`)?.focus({ preventScroll: true }));
  const plan = useMemo(() => chosen.map((c) => ({ c, at: effectiveAt(c, now) })), [chosen, now]);

  useEffect(() => {
    if (panel === "confirm") root.current?.querySelector<HTMLElement>('[data-nok="confirm-yes"]')?.focus({ preventScroll: true });
    if (panel === "why") root.current?.querySelector<HTMLElement>('[data-nok="reason"]')?.focus({ preventScroll: true });
    if (panel === "sendback") root.current?.querySelector<HTMLElement>('[data-nok="note"]')?.focus({ preventScroll: true });
  }, [panel]);

  function close(): boolean {
    if (panel) {
      const back = panel === "confirm" ? "approve" : "menu";
      setPanel(null);
      setError(null);
      focusNok(back);
      return true;
    }
    if (editing) {
      const ch = editing;
      setEditing(null);
      focusNok(`time-${ch}`);
      return true;
    }
    return false;
  }

  async function run(fn: () => Promise<string | null>) {
    setBusy(true);
    setError(null);
    const words = await fn();
    setBusy(false);
    if (words) setError(words);
  }

  const approveNow = () => run(async () => {
    return actions.approve(row, plan.map((p) => ({ channel: p.c.channel, at: p.at! })));
  });

  const menuAction = (v: string) => {
    setError(null);
    if (v === "snooze") void run(() => actions.snooze(row));
    else if (v === "to_drafts") void run(() => actions.toDrafts(row));
    else if (v === "remove") setPanel("why");
    else if (v === "send_back") setPanel("sendback");
  };

  const reasons = (r?: RemoveReason) => run(() => actions.remove(row, r));

  return (
    <div ref={root} className="contents" onKeyDown={(e) => { if (e.key === "Escape" && close()) { e.preventDefault(); e.stopPropagation(); } }}>
      <section aria-label={row.title} className="flex flex-col gap-3.5 rounded-lg border bg-card px-4 py-3.5">
        <div className="flex flex-wrap items-baseline gap-2">
          <h2 className="font-display text-[0.9375rem] font-semibold">{row.title}</h2>
          <span className="ml-auto">{row.usefulUntil ? <StatusPill tone="high">Useful until {dayLabel(row.usefulUntil, zone)}</StatusPill> : <StatusPill tone="med">No end date</StatusPill>}</span>
        </div>
        <p className="text-sm"><b>Why now.</b> {row.why}</p>
        <p className="-mt-2 text-micro text-muted-foreground">{madeLine(row, zone)}</p>
        {!row.canDecide && row.cannotDecideWhy ? <p className="rounded-lg bg-muted/60 px-3 py-2 text-sm" data-testid="cannot-decide">{row.cannotDecideWhy}</p> : null}

        <section className="flex flex-col gap-1" aria-label="Where and when it goes out">
          <h3 className="text-[0.8125rem] font-semibold">Where and when it goes out</h3>
          <RoleFence needs="edit" what="change this post" hideNote>
            <ul className="m-0 list-none p-0">
              {row.channels.map((c) => (
                <ChannelRow
                  key={c.channel}
                  row={row}
                  c={c}
                  zone={zone}
                  now={now}
                  editing={editing === c.channel}
                  onEdit={(open) => { setEditing(open ? c.channel : null); if (!open) focusNok(`time-${c.channel}`); }}
                  onSaveTime={(at) => actions.changeChannel(row, c.channel, { at })}
                  onChosen={(on) => { setError(null); if (!on && editing === c.channel) setEditing(null); setPanel(null); void actions.changeChannel(row, c.channel, { chosen: on }).then((w) => w && setError(w)); }}
                  onUseSuggested={(at) => void actions.changeChannel(row, c.channel, { at }).then((w) => w && setError(w))}
                />
              ))}
            </ul>
          </RoleFence>
        </section>

        <p className="rounded-lg bg-muted/60 px-3 py-2 text-[0.8125rem]">
          {row.usefulUntil ? <><b>Useful until {dayLabel(row.usefulUntil, zone)}.</b> {row.usefulWhy ?? ""}</> : <><b>No end date.</b> {row.usefulWhy ?? "This post stays true, so it waits here until you decide."}</>}
          {row.usefulUntil ? " After that it moves to your drafts, marked Past its date." : ""}
          {" "}If its time passes before you decide, nothing is posted: it stays here and Peakhour suggests the next good time.
        </p>

        {current ? (
          <Suspense fallback={<div role="status" aria-busy="true" aria-label="Loading the previews"><Skeleton className="h-72 w-full" /></div>}>
            <PreviewSection row={row} current={current} onTab={setTab} zone={zone} now={now} accountName={accountName} />
          </Suspense>
        ) : null}

        <RoleFence needs="edit" what="decide this post">
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" data-nok="approve" disabled={busy || !row.canDecide || !can("approve") || block !== null} onClick={() => { setError(null); setPanel("confirm"); }}>
              Approve {chosen.length} post{chosen.length === 1 ? "" : "s"}
            </Button>
            <Button asChild variant="outline"><Link href={create.href}>{create.label}</Link></Button>
            <Suspense fallback={<Button type="button" variant="ghost" disabled>Not now <ChevronDown aria-hidden /></Button>}>
              <NotNowMenu row={row} busy={busy} onAction={menuAction} />
            </Suspense>
          </div>
        </RoleFence>
        {block && row.canDecide ? <p className="text-micro text-muted-foreground">{block}</p> : null}
        <p className="text-micro text-muted-foreground">{create.note ? `${create.note} ` : ""}Editing keeps it waiting here. Scheduling it yourself in Create counts as your OK.</p>
        {error && panel === null ? <p role="alert" className="text-sm text-destructive-on-tint">{error}</p> : null}

        {panel === "why" ? (
          <div className="flex flex-col gap-2" role="group" aria-label="What was wrong">
            <b className="text-sm">What was wrong? It helps the next posts. Optional.</b>
            <div className="flex flex-wrap gap-1.5">
              {REMOVE_REASONS.map((r, i) => <Button key={r.value} type="button" size="sm" variant="outline" disabled={busy} data-nok={i === 0 ? "reason" : undefined} onClick={() => void reasons(r.value)}>{r.label}</Button>)}
              <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void reasons()}>Skip</Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => close()}>Back</Button>
            </div>
            {error ? <p role="alert" className="text-sm text-destructive-on-tint">{error}</p> : null}
          </div>
        ) : null}

        {panel === "sendback" ? (
          <div className="flex flex-col gap-2" role="group" aria-label="Send back with a note">
            <label htmlFor="nok-note" className="text-sm font-semibold">What should {row.madeBy.sentByName ?? "they"} change?</label>
            <textarea id="nok-note" data-nok="note" value={note} onChange={(e) => setNote(e.target.value)} rows={3} className="w-full rounded-lg border bg-background px-2.5 py-2 text-sm" aria-required />
            <div className="flex flex-wrap gap-1.5">
              <Button type="button" size="sm" disabled={busy || note.trim() === ""} onClick={() => void run(() => actions.sendBack(row, note.trim()))}>Send back</Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => close()}>Back</Button>
            </div>
            {error ? <p role="alert" className="text-sm text-destructive-on-tint">{error}</p> : null}
          </div>
        ) : null}
      </section>

      {panel === "confirm" ? (
        <div role="group" aria-label={`Approve and schedule ${chosen.length} post${chosen.length === 1 ? "" : "s"}`} className="flex flex-col gap-2 rounded-lg border border-primary bg-card px-4 py-3.5 shadow-lg" data-slot="needs-ok-confirm">
          <h3 className="font-display text-[0.9375rem] font-semibold">Approve and schedule {chosen.length} post{chosen.length === 1 ? "" : "s"}?</h3>
          <ul className="m-0 flex list-disc flex-col gap-0.5 pl-5 text-sm">
            {plan.map((p) => <li key={p.c.channel}>{p.c.name}{p.c.contentType ? `, ${p.c.contentType.toLowerCase()}` : ""} · {whenLabel(p.at, zone, now)}</li>)}
          </ul>
          <p className="text-micro text-muted-foreground">Public posts. No more Peaks are used. Until they go out you can change the time or cancel them on Calendar, and that never needs another OK.</p>
          {error ? <p role="alert" className="text-sm text-destructive-on-tint">{error}</p> : null}
          <div className="flex flex-wrap gap-1.5">
            <Button type="button" data-nok="confirm-yes" disabled={busy || plan.some((p) => !p.at)} onClick={() => void approveNow()}>{busy ? "Scheduling…" : <>Approve and schedule <span className="font-normal opacity-80">· free</span></>}</Button>
            <Button type="button" variant="ghost" disabled={busy} onClick={() => close()}>Back</Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
