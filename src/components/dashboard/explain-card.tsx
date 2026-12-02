"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Sparkles, RefreshCw, Loader2, Lightbulb, Zap } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { useCreditsBalance, useCreditsRateCard, getCapStatus, isNoPlan, CREDITS_KEY } from "@/hooks/use-credits";
import { useQueryClient } from "@tanstack/react-query";
import { NO_PLAN_COPY, NO_PLAN_HREF, NO_PLAN_ACTION, PLAN_INACTIVE_CODE } from "@/lib/no-plan";
import { peaksCostSentence } from "@/lib/peaks-price-label";
import { useExplain, type ExplainSurface, type ExplainNarration } from "@/hooks/use-explain";

/** The billable useCase (cfg_ai_models, mongodb migration 164) — used to read
 *  the true per-generation cost off the rate card. */
const EXPLAIN_USE_CASE = "metrics_translate_dashboard";

/** Sentiment → left-accent colour for the narration card. */
const ACCENT: Record<ExplainNarration["sentiment"], string> = {
  positive: "border-l-success/40",
  neutral: "border-l-muted-foreground/40",
  concern: "border-l-warning",
};

/**
 * The user-triggered, Peaks-metered Tier-2 "Explain this" card. Deterministic
 * Tier-1 always renders above it; this is the optional plain-English gloss the
 * owner opts into. Renders nothing when there's no week-over-week comparison to
 * explain (the Tier-1 "not enough history" banner covers that state).
 */
export function ExplainCard({ surface, resource }: { surface: ExplainSurface; resource?: string }) {
  const { query, generate } = useExplain(surface, resource);
  const { data: balance } = useCreditsBalance();
  const queryClient = useQueryClient();
  const { data: rateCard } = useCreditsRateCard();
  const [outOfPeaks, setOutOfPeaks] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const data = query.data;
  // Nothing to explain yet (first week / not connected / still syncing) — stay
  // out of the way; the deterministic dashboard already speaks to those states.
  if (query.isLoading || !data || !data.available) return null;

  const narration = data.narration;
  const pending = generate.isPending;
  // Pre-flight: don't let the click fail into a 429 if we already know they're
  // capped (also shows the nudge proactively, not just reactively).
  // A1: no active plan comes from the balance alone (a PLAN_INACTIVE refusal re-reads it), so it clears itself when a plan is chosen.
  const noPlan = isNoPlan(balance);
  const hardCapped = getCapStatus(balance) === "hard" || outOfPeaks || noPlan;

  // True cost from the rate card, NOT a hard-coded guess — the price lives in
  // cfg_ai_models and ops can retune it. Falls back to unit-less copy rather
  // than a wrong number while the card loads.
  //
  // ★VIA `peaksCostSentence`, WHICH BRANCHES ON `free`. The old line read
  // `cost ? … : "Uses Peaks."`, and a free task's multiplier is `0` — falsy —
  // so this told the merchant a free action costs Peaks, in the sentence
  // printed BESIDE THE BUTTON before they click it. See the helper's header.
  const rateRow = rateCard?.useCases.find((u) => u.useCase === EXPLAIN_USE_CASE);
  const costLabel = peaksCostSentence(rateRow);

  const run = (refresh: boolean) => {
    if (hardCapped) return;
    setErrorMsg(null);
    generate.mutate(
      { refresh },
      {
        onError: (err) => {
          // Peaks hard cap (requireUnderFairUse → 429) — meter, don't paywall:
          // an honest top-up nudge, never a raw error.
          if (err instanceof ApiError && err.code === PLAN_INACTIVE_CODE) {
            void queryClient.invalidateQueries({ queryKey: [CREDITS_KEY] });
          } else if (err instanceof ApiError && (err.code === "CREDITS_EXHAUSTED" || err.status === 429)) {
            setOutOfPeaks(true);
          } else {
            // Any other failure (model hiccup / network) — surface it, don't
            // leave the user staring at a reset button with no feedback.
            setErrorMsg("Couldn't generate that explanation — please try again.");
            toast.error("Couldn't generate the explanation. Please try again.");
          }
        },
      },
    );
  };

  return (
    <Card className={narration ? `border-l-4 ${ACCENT[narration.sentiment]}` : undefined}>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Sparkles className="h-4 w-4 text-primary" />
            Explain this
          </CardTitle>
          {narration && (
            <Button
              size="sm"
              variant="ghost"
              disabled={pending || hardCapped}
              onClick={() => run(true)}
              title={
                data.stale
                  ? `The data has moved on — refresh the explanation (${costLabel})`
                  : `Regenerate (${costLabel})`
              }
            >
              <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${pending ? "animate-spin" : ""}`} />
              {data.stale ? "Refresh" : "Regenerate"}
            </Button>
          )}
        </div>
        {narration && data.stale && (
          <p className="text-xs text-warning-on-tint">
            Your numbers have changed since this was written.
          </p>
        )}
      </CardHeader>

      <CardContent className="space-y-3">
        {/* Additive banners — never replace the narration/button below. */}
        {hardCapped && (
          <div className="flex items-center justify-between gap-3 rounded-md border border-warning/30 bg-warning/10 p-3 text-sm">
            <span className="text-warning-on-tint">
              {noPlan ? NO_PLAN_COPY : "You're out of Peaks for now — top up to generate more explanations."}
            </span>
            <Button asChild size="sm" variant="outline">
              <Link href={noPlan ? NO_PLAN_HREF : "/dashboard/peaks"}>
                <Zap className="mr-1.5 h-3.5 w-3.5" />
                {noPlan ? NO_PLAN_ACTION : "Peaks"}
              </Link>
            </Button>
          </div>
        )}
        {errorMsg && (
          <p className="rounded-md border border-destructive/30 bg-destructive/10 p-2.5 text-sm text-destructive-on-tint">
            {errorMsg}
          </p>
        )}

        {!narration ? (
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">
              Turn this week&apos;s numbers into plain English — what changed, and what to do next.
            </p>
            <Button size="sm" disabled={pending || hardCapped} onClick={() => run(false)}>
              {pending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="mr-2 h-4 w-4" />
              )}
              Explain this week
            </Button>
            <p className="text-xs text-muted-foreground">{costLabel}</p>
          </div>
        ) : (
          <>
            <p className="text-sm font-semibold">{narration.headline}</p>
            <ul className="space-y-1.5">
              {narration.lines.map((line, i) => (
                <li key={i} className="flex items-start gap-2 text-sm text-muted-foreground">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-muted-foreground/50" aria-hidden />
                  {line}
                </li>
              ))}
            </ul>
            {narration.nextAction && (
              <div className="flex items-start gap-2 rounded-md bg-muted/50 p-2.5 text-sm">
                <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <span>
                  <span className="font-medium">Do this: </span>
                  {narration.nextAction}
                </span>
              </div>
            )}
            <p className="text-xs text-muted-foreground">
              {/* Same `free`-aware branch as `costLabel` — this line had the
                  identical `cost ?` bug, and it is the one a merchant reads
                  before clicking Regenerate. */}
              {rateRow?.free
                ? "Regenerating is free."
                : rateRow
                  ? `Regenerating uses about ${rateRow.creditMultiplier} more Peaks.`
                  : "Regenerating spends Peaks again."}
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
