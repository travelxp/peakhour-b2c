"use client";

import Link from "next/link";
import { WindowPicker } from "@/components/console/window-picker";
import { cn } from "@/lib/utils";
import { sparkPoints, type TileModel } from "@/lib/home-v2";

const TONE = { good: "text-success-on-tint", bad: "text-destructive-on-tint", flat: "text-muted-foreground" } as const;
const ARROW = { good: "▲", bad: "▼", flat: "–" } as const;
const WORD = { good: "better", bad: "worse", flat: "no change" } as const;

function Spark({ series }: { series?: number[] }) {
  const pts = sparkPoints(series);
  if (!pts) return null;
  const last = pts.split(" ").pop()!.split(",");
  return (
    <svg viewBox="0 0 64 24" aria-hidden className="h-6 w-16 overflow-visible max-[560px]:w-10">
      <polyline points={pts} fill="none" stroke="currentColor" className="text-muted-foreground" strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={last[0]} cy={last[1]} r={2.8} className="fill-foreground" />
    </svg>
  );
}

function PerfTile({ t }: { t: TileModel }) {
  const na = t.value === null;
  return (
    <Link href={t.href} data-slot="perf-tile" data-na={na && !t.pending ? "" : undefined} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-end gap-x-2 rounded-lg border bg-card px-3 py-2.5 hover:border-muted-foreground focus-visible:outline-2 focus-visible:outline-ring">
      <span className="col-span-full text-[0.78rem] text-muted-foreground">{t.label}{t.dates ? <span data-slot="perf-dates"> · {t.dates}</span> : null}</span>
      {t.pending ? (
        <span role="status" aria-label={`Loading ${t.label}`} className="col-span-full h-[1.9rem] w-16 animate-pulse rounded bg-muted/60" />
      ) : na ? (
        <span className="col-span-full text-[0.84rem] font-medium leading-[1.9] text-muted-foreground">{t.na}</span>
      ) : (
        <>
          <span className="whitespace-nowrap font-display text-[1.19rem] font-semibold leading-[1.3] tabular-nums max-[560px]:text-[1.06rem]">{t.value}</span>
          <Spark series={t.series} />
        </>
      )}
      {t.note ? <span className="col-span-full text-micro text-muted-foreground">{t.note}</span> : null}
      {!na && !t.pending && (t.delta || t.from) ? (
        <span className="col-span-full text-micro text-muted-foreground">
          {t.delta ? (
            <b className={cn("font-semibold", TONE[t.delta.tone])}>
              <span aria-hidden>{ARROW[t.delta.tone]} </span>
              {t.delta.value}
              <span className="sr-only"> ({WORD[t.delta.tone]})</span>
            </b>
          ) : null}
          {t.from ? ` ${t.from}` : null}
        </span>
      ) : null}
    </Link>
  );
}

/** Business performance: up to five numbers, each opens its own page. 0 is a real zero; a number we cannot read says why. */
export function Performance({ tiles, days, compare, updated, loading, empty }: { tiles: TileModel[]; days: number; compare: boolean; updated: string | null; loading: boolean; empty: boolean }) {
  if (empty && !loading) {
    return (
      <section aria-label="Business performance" className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5">
        <div className="flex flex-wrap items-baseline gap-2.5">
          <h2 className="font-display text-[0.9375rem] font-semibold">Business performance</h2>
          <span className="text-sm text-muted-foreground">Your numbers show here after you connect your store or website.</span>
        </div>
      </section>
    );
  }
  return (
    <section aria-label="Business performance" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2.5">
        <h2 className="font-display text-[0.9375rem] font-semibold">Business performance</h2>
        <span className="min-w-28 flex-1 text-sm text-muted-foreground">{[compare ? `compared with the ${days} days before` : null, updated].filter(Boolean).join(" · ")}</span>
        <WindowPicker compare={false} custom={false} />
      </div>
      {loading ? (
        <div role="status" aria-label="Loading business performance" className="grid gap-2.5 [grid-template-columns:repeat(auto-fit,minmax(172px,1fr))]">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-[74px] animate-pulse rounded-lg border bg-muted/40" />
          ))}
        </div>
      ) : (
        <div className="grid gap-2.5 [grid-template-columns:repeat(auto-fit,minmax(172px,1fr))] max-[560px]:grid-cols-2">
          {tiles.map((t) => (
            <PerfTile key={t.key} t={t} />
          ))}
        </div>
      )}
    </section>
  );
}
