"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ChannelLogo } from "@/components/console/channel-logo";
import type { Session } from "./use-create-session";
import { isWpArticle, popFootnote, popTitle, scheduleCount, timeProblem, xPriceKnown, type PageVersion, versionName } from "@/lib/content-create-versions";

/** The small box under Schedule or Publish now: only when pressed, only the versions not yet scheduled, each with its time, and what it costs. */
export function ConfirmBox({ kind, targets, problem, leftOut = [], siteOf = (v) => versionName(v.platform), xPeaks, busy, onConfirm }: {
  kind: "sch" | "pub";
  targets: PageVersion[];
  problem: (v: PageVersion) => string | null;
  /** Articles this press does not take at all, with why. */
  leftOut?: Array<{ v: PageVersion; why: string }>;
  siteOf?: (v: PageVersion) => string;
  xPeaks: number | null | undefined;
  busy: boolean;
  onConfirm: (sending: PageVersion[]) => void;
}) {
  const bad = targets.map((v) => ({ v, why: problem(v) })).filter((x) => x.why);
  // ★a held article does not hold the other channels: they go, and the box says which one stays. Alone, it holds the button.
  const othersGo = targets.some((v) => !isWpArticle(v) || !bad.some((x) => x.v === v));
  const held = othersGo ? bad.filter((x) => isWpArticle(x.v)) : [];
  const sending = targets.filter((v) => !held.some((x) => x.v === v));
  const blocking = bad.filter((x) => !held.includes(x));
  const stays = [...leftOut, ...held.map((x) => ({ v: x.v, why: x.why! }))];
  const hasX = sending.some((v) => v.platform === "x");
  return (
    <div className="space-y-3">
      <h3 className="text-sm font-semibold">{popTitle(kind, sending.length)}</h3>
      <ul className="space-y-1.5 text-sm">
        {sending.map((v) => (
          <li key={v.platform} className="flex items-center gap-2">
            <ChannelLogo channel={v.platform} size={14} />
            <span className="flex-1">{versionName(v.platform)}</span>
            {kind === "sch" && <span className="text-xs text-muted-foreground">{v.time.replace("T", " ")}</span>}
          </li>
        ))}
      </ul>
      {stays.map(({ v, why }) => <p key={v.platform} role="status" className="text-xs text-destructive-on-tint">The article for {siteOf(v)} is left out. {why}</p>)}
      {blocking.map(({ v, why }) => <p key={v.platform} role="alert" className="text-xs text-destructive-on-tint">{versionName(v.platform)}: {why}</p>)}
      <p className="text-xs text-muted-foreground">{popFootnote(kind, xPeaks, hasX)}</p>
      <Button size="sm" disabled={busy || blocking.length > 0 || sending.length === 0 || !xPriceKnown(xPeaks, hasX)} onClick={() => onConfirm(sending)}>
        {kind === "sch" ? scheduleCount(sending.length) : "Publish now"}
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
