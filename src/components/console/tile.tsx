import Link from "next/link";
import { cn } from "@/lib/utils";
import { fmtNum } from "@/lib/number-format";

export type DeltaTone = "good" | "bad" | "flat";

export interface TileDelta {
  /** "22%" or "6": the change, without arrow. */
  /** A string, or a node where the figure carries an icon. */
  value: React.ReactNode;
  tone: DeltaTone;
  /** Words after it, usually the window's `compareLabel` ("vs prior 28 days"). */
  vs?: string;
  /** Overrides the arrow, which follows the tone (good up, bad down). A number that fell and is better says "▼" with a good tone. */
  arrow?: "▲" | "▼" | "–";
  /** What a screen reader hears after the delta; defaults from the tone ("better", "worse", "no change"). Pass "" when the delta is not a change (a "5,000 left" line). */
  srWord?: string;
}

export interface TileProps {
  label: string;
  /** The number, already formatted (money in the store currency, Peaks labelled "Peaks"). */
  value?: React.ReactNode;
  /** Unit beside the value ("orders", "%"). A tile never switches unit. */
  unit?: string;
  delta?: TileDelta;
  /** Where the number comes from, one line ("31 orders · organic post links only"). */
  source?: React.ReactNode;
  /** Makes the whole tile a link. Do not put links in `source` when set. */
  href?: string;
  /** The reason there is no number ("TikTok shares views after its review"). Shows instead of the value, never 0 (rule E2). */
  na?: string;
  /** The delta is still being read: its line's height is kept so the tile does not jump when it arrives. */
  deltaPending?: boolean;
  className?: string;
}

const ARROW: Record<DeltaTone, string> = { good: "▲", bad: "▼", flat: "–" };
const TONE_CLASS: Record<DeltaTone, string> = { good: "text-success-on-tint", bad: "text-destructive-on-tint", flat: "text-muted-foreground" };
const TONE_WORD: Record<DeltaTone, string> = { good: "better", bad: "worse", flat: "no change" };

/**
 * One number: label, value (font-display, tabular-nums), optional unit, delta against the prior window (arrow + words, so colour is not the only signal),
 * source line and link. Pass `na` instead of `value` when the number cannot be shown; the reason replaces it.
 * Example: `<Tile label="Orders" value="31" delta={{ value: "22%", tone: "good", vs: w.compareLabel }} source="organic post links only" />`
 */
export function Tile({ label, value, unit, delta, deltaPending, source, href, na, className }: TileProps) {
  const body = (
    <>
      <span className="text-sm text-muted-foreground">{label}</span>
      {na ? (
        <span className="text-[0.9375rem] font-medium text-muted-foreground" data-slot="tile-na">{na}</span>
      ) : (
        <span className="font-display text-2xl font-semibold leading-tight tabular-nums">
          {value}
          {unit ? <span className="ml-1 text-sm font-normal text-muted-foreground">{unit}</span> : null}
        </span>
      )}
      {delta && !na && (
        <span className={cn("text-micro", TONE_CLASS[delta.tone])} data-tone={delta.tone}>
          <span aria-hidden>{delta.arrow ?? ARROW[delta.tone]} </span>
          {delta.value}
          {delta.vs ? ` ${delta.vs}` : ""}
          {(delta.srWord ?? TONE_WORD[delta.tone]) ? <span className="sr-only"> ({delta.srWord ?? TONE_WORD[delta.tone]})</span> : null}
        </span>
      )}
      {deltaPending && !delta && !na && <span aria-hidden data-slot="tile-delta-pending" className="text-micro">&nbsp;</span>}
      {source && <span className="text-micro text-muted-foreground">{source}</span>}
    </>
  );
  const cls = cn("flex min-w-0 flex-col gap-0.5 rounded-lg border bg-card px-3.5 py-3", href && "hover:border-primary focus-visible:outline-2 focus-visible:outline-ring", className);
  return href ? (
    <Link href={href} data-slot="tile" className={cls}>
      {body}
    </Link>
  ) : (
    <div data-slot="tile" data-na={na ? "" : undefined} className={cls}>
      {body}
    </div>
  );
}

/** The tile row: auto-fit columns of at least 10rem, 12px gap. Example: `<TileGrid><Tile .../><Tile .../></TileGrid>` */
export function TileGrid({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div data-slot="tile-grid" className={cn("grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(10rem,1fr))]", className)}>
      {children}
    </div>
  );
}

/**
 * Delta of `now` against `prior` as a TileDelta. `higherIsBetter` (default true) decides good or bad; no prior or a prior of 0 gives undefined
 * (never an invented percentage). Equal values are flat. Example: `delta={deltaOf(cur, prev, { vs: w.compareLabel })}`
 */
export function deltaOf(now: number | null | undefined, prior: number | null | undefined, opts: { higherIsBetter?: boolean; vs?: string; asPoints?: boolean } = {}): TileDelta | undefined {
  if (now == null || prior == null || !Number.isFinite(now) || !Number.isFinite(prior)) return undefined;
  const up = opts.higherIsBetter ?? true;
  if (now === prior) return { value: "no change", tone: "flat", vs: opts.vs };
  const diff = now - prior;
  let value: string;
  if (opts.asPoints) value = `${fmtNum(Math.abs(diff), { maximumFractionDigits: 1 })}`;
  else {
    if (prior === 0) return undefined;
    value = `${Math.round(Math.abs(diff / prior) * 100)}%`;
  }
  return { value, tone: diff > 0 === up ? "good" : "bad", vs: opts.vs };
}
