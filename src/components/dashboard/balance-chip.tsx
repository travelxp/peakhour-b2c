"use client";

import Link from "next/link";
import { Zap, Infinity as InfinityIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCreditsBalance, getCapStatus, spendableCap, isNoPlan, NO_PLAN_COPY, NO_PLAN_HREF } from "@/hooks/use-credits";
import { fmtNum } from "@/lib/number-format";

/**
 * Peaks balance in the dashboard top bar, as a fuel gauge.
 *
 * ★IT IS A GAUGE RATHER THAN A NUMBER BECAUSE A NUMBER MEANS NOTHING ALONE.
 * "4.2k Peaks" is not information unless you have memorised your plan's
 * allowance; the fill bar answers "am I fine?" without arithmetic, and it does
 * it in the corner of the eye rather than by being read. That is also why the
 * chip earns a border and a fill in the chrome at all — it carries meaning, so
 * it is not decoration competing with the page.
 *
 * ★AND IT ONLY RAISES ITS VOICE AT THE CAPS. Ordinary state is the neutral
 * border and a brand-gold fill; amber and red arrive from `getCapStatus`, which
 * is the api's own `blocked` for the hard case rather than arithmetic done here.
 * A chip that is always saturated is one the user stops seeing by week two,
 * which is exactly when it first needs to be noticed.
 *
 * Unlimited plans get the glyph and no bar: there is no fraction to draw, and a
 * full bar would read as "nearly out" to anyone scanning shapes.
 */

function fmt(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

/** Fill + text per cap state. Verified ≥3:1 for the bar (non-text) and ≥4.5:1
 *  for the label in both themes. */
const CAP_STYLES: Record<
  "none" | "soft" | "hard",
  { text: string; bar: string; ring: string }
> = {
  none: {
    text: "text-foreground",
    bar: "bg-brand-strong",
    ring: "border-border hover:border-brand/50",
  },
  soft: {
    text: "text-warning-on-tint",
    bar: "bg-warning",
    ring: "border-warning/40 hover:border-warning/70",
  },
  hard: {
    text: "text-destructive-on-tint",
    bar: "bg-destructive",
    ring: "border-destructive/45 hover:border-destructive/75",
  },
};

/**
 * `compact` is the phone bar's version: the glyph and the number, no gauge and no word (the link says "Peaks" to a reader).
 * The chip is visible at EVERY width (Console redesign, header spec): a merchant on a phone must still see what is left.
 * While the balance loads it holds its place; when it cannot be read it says so ("Peaks ?"), never a made-up number.
 */
export function BalanceChip({ compact = false }: { compact?: boolean }) {
  const { data: balance, isError } = useCreditsBalance();

  if (!balance) {
    return (
      <Link
        href="/dashboard/peaks"
        title={isError ? "Couldn't read your Peaks balance. Open Peaks." : "Loading your Peaks balance"}
        className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1 text-xs font-medium text-muted-foreground"
      >
        <Zap className="size-3.5" aria-hidden />
        <span className="tabular-nums">{isError ? "?" : "…"}</span>
        {!compact && <span>Peaks</span>}
        <span className="sr-only">{isError ? "Peaks balance could not be read" : "Peaks balance loading"}</span>
      </Link>
    );
  }

  const capStatus = getCapStatus(balance);
  const styles = CAP_STYLES[capStatus];

  if (balance.unlimited) {
    return (
      <Link
        href="/dashboard/peaks"
        title="Unlimited Peaks — click for the rate card"
        className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-brand/50 hover:text-foreground"
      >
        <Zap className="size-3.5 text-brand-strong" aria-hidden />
        <InfinityIcon className="size-3.5" aria-hidden />
        <span className={compact ? "sr-only" : undefined}>Peaks</span>
      </Link>
    );
  }

  if (isNoPlan(balance)) {
    return (
      <Link
        href={NO_PLAN_HREF}
        title={NO_PLAN_COPY}
        className="inline-flex items-center gap-1.5 rounded-lg border border-destructive/45 px-2.5 py-1 text-xs font-medium text-destructive-on-tint transition-colors hover:border-destructive/75"
      >
        <Zap className="size-3.5" aria-hidden />
        <span className={compact ? "sr-only" : undefined}>No active subscription</span>
      </Link>
    );
  }

  const cap = spendableCap(balance);
  // Guard the divide: a plan misconfigured to a zero cap would otherwise make
  // this NaN and the bar would silently not render.
  const pct = cap > 0 ? Math.max(0, Math.min(100, (balance.remaining / cap) * 100)) : 0;
  // A sliver rather than nothing at 0.4%: a bar that disappears entirely reads
  // as "this element failed to load", not as "you are nearly out".
  const width = balance.remaining > 0 ? Math.max(pct, 3) : 0;

  return (
    <Link
      href="/dashboard/peaks"
      title={`${fmtNum(balance.remaining)} of ${fmtNum(cap)} Peaks remaining`}
      className={cn(
        "group flex flex-col gap-1 rounded-lg border px-2.5 py-1 transition-colors",
        styles.ring,
      )}
    >
      <span className={cn("flex items-center gap-1.5 text-xs font-medium leading-none", styles.text)}>
        <Zap className="size-3.5" aria-hidden />
        <span className="tabular-nums">{compact ? fmt(balance.remaining) : fmtNum(balance.remaining)}</span>
        <span className={cn("text-muted-foreground", compact && "sr-only")}>Peaks</span>
      </span>
      {/* The gauge. `aria-hidden` because the accessible answer is already in
          the link's title and its text — a progressbar role here would make a
          screen reader announce the same figure twice, once as prose and once
          as a percentage. */}
      <span aria-hidden className={cn("h-1 w-full overflow-hidden rounded-full bg-muted", compact && "hidden")}>
        <span
          className={cn("block h-full rounded-full transition-[width] duration-500 ease-brand", styles.bar)}
          style={{ width: `${width}%` }}
        />
      </span>
    </Link>
  );
}
