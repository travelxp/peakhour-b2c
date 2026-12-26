"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ChannelLogo } from "@/components/console/channel-logo";
import type { Session } from "./use-create-session";
import { popFootnote, popTitle, scheduleCount, timeProblem, xPriceKnown, type PageVersion, versionName } from "@/lib/content-create-versions";

/** The small box under Schedule or Publish now: only when pressed, only the versions not yet scheduled, each with its time, and what it costs. */
export function ConfirmBox({ kind, targets, problem, xPeaks, busy, onConfirm }: { kind: "sch" | "pub"; targets: PageVersion[]; problem: (v: PageVersion) => string | null; xPeaks: number | null | undefined; busy: boolean; onConfirm: () => void }) {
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

/** "Schedule only this" and "Try X again" go through the same box as Schedule and Publish now: the same price line, and X stays off until its price is read. */
export function OneVersionConfirm({ s, v, kind, label, disabled, primary }: { s: Session; v: PageVersion; kind: "sch" | "pub"; label: string; disabled?: boolean; primary?: boolean }) {
  const [open, setOpen] = useState(false);
  const busy = s.busy !== "idle" || s.viewerNote !== null;
  const problem = (x: PageVersion) => (kind === "sch" ? (s.problems(x)[0] ?? timeProblem(x.time, new Date(), s.zone.id)) : (s.problems(x)[0] ?? null));
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button size="sm" variant={primary ? "default" : "outline"} disabled={busy || !!disabled}>{label}</Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80">
        <ConfirmBox
          kind={kind}
          targets={[v]}
          problem={problem}
          xPeaks={s.xPeaks}
          busy={busy}
          onConfirm={() => {
            setOpen(false);
            void (kind === "sch" ? s.schedule([v.platform]) : s.retry(v.platform));
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

export function RetryButton({ s, v }: { s: Session; v: PageVersion }) {
  return <OneVersionConfirm s={s} v={v} kind="pub" label={`Try ${versionName(v.platform)} again`} />;
}
