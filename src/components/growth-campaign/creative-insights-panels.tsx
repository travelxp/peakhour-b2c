"use client";
import { fmtNum } from "@/lib/number-format";

import { useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatusPill } from "@/components/console/status-pill";
import { ApiError } from "@/lib/api";
import { PEAKS_ACTIONS } from "@/lib/api/peaks";
import type { CreativeInsight, CreativeTraitsResult } from "@/lib/api/growth";
import { usePeaksQuote, quoteTokenFor } from "@/hooks/use-peaks-quote";
import { chargedTaskRefusal, toastChargedRefusal } from "@/hooks/use-audience-plan";
import { useCanSpend } from "@/hooks/use-can-spend";
import { useCreativeTraits } from "@/hooks/use-creative-insights";
import { PriceLine } from "@/components/audience/discover-audiences-dialog";
import { StudioLink } from "./studio-link";

/** Money in the currency the ads were bought in (not the organisation's), two decimals. */
function money(amount: number, currency: string): string {
  return fmtNum(amount, { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** How one ad reads in each place it can run. A row that does not fit says why. */
export function PlacementPreviews({ insight }: { insight: CreativeInsight | undefined }) {
  if (!insight) return null;
  if (insight.placements.length === 0) return <p className="text-sm text-muted-foreground">No placement previews for this channel yet.</p>;
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">In every place it shows</p>
      <ul className="space-y-2">
        {insight.placements.map((p) => (
          <li key={p.placement} className="rounded-md border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{p.label}</span>
              {p.shape && <span className="text-muted-foreground">{p.shape}</span>}
              <StatusPill tone={p.fits ? "ok" : "med"}>{p.fits ? "Fits" : "Needs a change"}</StatusPill>
            </div>
            {p.headline && <p className="mt-1 font-medium">{p.headline}</p>}
            {p.body && <p className="whitespace-pre-wrap text-muted-foreground">{p.body}</p>}
            {p.description && <p className="text-muted-foreground">{p.description}</p>}
            {p.issues.length > 0 && <ul className="mt-1 list-disc pl-5 text-warning-on-tint">{p.issues.map((i) => <li key={i}>{i}</li>)}</ul>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Getting tired: the fall in clicks per view, and why how often people saw it is not shown. */
export function TiredLine({ insight }: { insight: CreativeInsight | undefined }) {
  if (!insight) return null;
  const t = insight.tired;
  const word = t.state === "tired" ? "Getting tired" : t.state === "fine" ? "Holding up" : "Not enough to say";
  return (
    <p className="flex flex-wrap items-center gap-2 text-sm">
      <StatusPill tone={t.state === "tired" ? "high" : t.state === "fine" ? "ok" : "med"}>{word}</StatusPill>
      <span className="text-muted-foreground">
        {t.ctrDropPct !== null ? `Clicks per view are ${t.ctrDropPct >= 0 ? `down ${t.ctrDropPct}%` : `up ${-t.ctrDropPct}%`} on the 7 days before. ` : ""}
        {t.reason ?? ""} {t.frequencyReason}
      </span>
    </p>
  );
}

/** What your best ads have in common: a priced read of the ads with results. The price is shown first; too few ads says so and costs nothing. */
export function BestAdsTraits({ traits, pending }: { traits: { ready: boolean; reason: string | null; ads: number } | null; pending: boolean }) {
  const run = useCreativeTraits();
  const [result, setResult] = useState<CreativeTraitsResult | null>(null);
  // ★OWNER OR ADMIN ONLY (re-audit C4): the api route refuses anyone else, so the button and its price are not shown to them (no quote is asked for either).
  const canSpend = useCanSpend();
  const price = usePeaksQuote(PEAKS_ACTIONS.creativeTraits, !!traits?.ready && canSpend === true);

  function ask() {
    run.mutate(quoteTokenFor(price).quoteToken, {
      onSuccess: (res) => setResult(res),
      onError: (err) => {
        const refusal = err instanceof ApiError ? chargedTaskRefusal(err.code, err.message) : undefined;
        if (refusal) toastChargedRefusal(refusal);
        else if (err instanceof ApiError && (err.code === "NOT_ENOUGH_RESULTS" || err.code === "FORBIDDEN" || err.code === "QUOTE_NOT_HONOURED")) toast.error(err.message);
        else toast.error("We could not read your ads just now.", { description: "You were not charged." });
      },
    });
  }

  return (
    <section aria-labelledby="traits-h" className="space-y-3 rounded-lg border bg-card p-4">
      <h2 id="traits-h" className="font-display text-base font-semibold">What your best ads have in common</h2>
      {!traits ? (
        <p className="text-sm text-muted-foreground">{pending ? "Loading" : "No ads with results yet."}</p>
      ) : !traits.ready ? (
        <p className="text-sm text-muted-foreground">{traits.reason ?? "Not enough ads with results yet."}</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">Peakhour reads {traits.ads} of your ads that have results and puts into words what the cheapest ones share.</p>
          {canSpend === true ? (
            <div className="flex flex-wrap items-center gap-3">
              <Button size="sm" onClick={ask} disabled={run.isPending || price.loading}>
                {run.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {result ? "Read them again" : "Find what they have in common"}
              </Button>
              <PriceLine price={price} />
            </div>
          ) : canSpend === false ? (
            <p className="text-micro text-muted-foreground">Only an owner or admin can ask for this, because it uses Peaks.</p>
          ) : null}
        </>
      )}
      {result && (
        <div className="space-y-2">
          <p className="text-micro text-muted-foreground">From {result.basedOnAds} ads over the last {result.windowDays} days. All ads together cost {money(result.overallCostPerOutcome, result.currency)} for each result.</p>
          {result.traits.length === 0 ? (
            <p className="text-sm">Nothing stood out across these ads.</p>
          ) : (
            <ul className="space-y-2">
              {result.traits.map((t) => (
                <li key={t.title} className="rounded-md border p-3 text-sm">
                  <p className="font-medium">{t.title}</p>
                  <p className="text-muted-foreground">{t.detail}</p>
                  <p className="mt-1 text-micro text-muted-foreground">{t.ads} ads share it · {money(t.costPerOutcome, result.currency)} for each result</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

/** Write new ads: hands off to Studio, which writes the words and makes the pictures and shows its own price first. */
export function WriteNewAds() {
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <StudioLink label="Write new ads" />
      <span className="text-muted-foreground">Studio writes the words and makes the pictures, and shows its price before it starts.</span>
    </div>
  );
}
