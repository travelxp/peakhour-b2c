"use client";

import * as React from "react";
import { Input } from "@ui-sdk/react/input";
import { ActionButton } from "./sdk-controls";
import { ApiError } from "@/lib/api";
import { PEAKS_ACTIONS } from "@/lib/api/peaks";
import { applyWords, connectedChannels, planUnclearQuestion, type CampaignPlan, type ConnectionMap } from "@/lib/api/campaign-plan";
import { usePeaksQuote, quoteTokenFor } from "@/hooks/use-peaks-quote";
import { useQueryClient } from "@tanstack/react-query";
import { usePlanWords } from "./use-plan-drafts";

/** What a refused or failed change says. Every line says whether the merchant was charged. */
export function wordsErrorLine(err: unknown): string {
  const code = err instanceof ApiError ? err.code : undefined;
  switch (code) {
    case "CREDITS_EXHAUSTED": return "You don't have enough Peaks for this. Nothing was changed and nothing was charged.";
    case "FORBIDDEN": return "Changing a plan in your own words uses Peaks, so it takes an editor role. Change any part below by hand.";
    case "PRICE_UNAVAILABLE": return "This has no price set just now, so nothing was changed. You were not charged. Change any part below by hand.";
    case "QUOTE_NOT_HONOURED": return "The price changed while you were looking. Check the new price, then try again. You were not charged.";
    case "PLAN_WORDS_NOT_RELEASED": return "Changing a plan in words is not available yet. You were not charged. Change any part below by hand.";
    case "VALIDATION_ERROR": return "Say it in 3 to 600 characters. You were not charged.";
    default: return "We could not change the plan just now. Try again in a moment, or change any part below by hand. If you were charged, it shows on your Peaks page.";
  }
}

/**
 * "Change the plan in words" (CA-2): a sentence changes the fields it names and nothing else. The price is the api's own quote, shown on the button; it is charged
 * only when fields come back. The change is shown in a sentence and applied to the plan on screen, which saves like any other edit.
 */
export function PlanWords({ plan, connections, canEdit, onApply }: { plan: CampaignPlan; connections: ConnectionMap | null; canEdit: boolean; onApply: (next: CampaignPlan) => void }) {
  const [text, setText] = React.useState("");
  const [done, setDone] = React.useState<string | null>(null);
  const [question, setQuestion] = React.useState<string | null>(null);
  const [failure, setFailure] = React.useState<string | null>(null);
  const words = usePlanWords();
  const queryClient = useQueryClient();
  const price = usePeaksQuote(PEAKS_ACTIONS.planInWords, canEdit);
  const sentence = text.trim();
  const ready = canEdit && sentence.length >= 3 && price.quote !== undefined && !words.isPending && !!connections;

  async function apply() {
    if (!ready) return;
    setDone(null);
    setQuestion(null);
    setFailure(null);
    try {
      const r = await words.mutateAsync({ text: sentence, currency: plan.currency, planId: plan.id, connectedChannels: connectedChannels(connections), ...quoteTokenFor(price) });
      onApply(applyWords(plan, r.fields));
      setDone(r.restatement);
      setText("");
    } catch (err) {
      const q = planUnclearQuestion(err);
      if (q) setQuestion(q);
      else {
        setFailure(wordsErrorLine(err));
        if (err instanceof ApiError && err.code === "QUOTE_NOT_HONOURED") void queryClient.resetQueries({ queryKey: ["peaks-quote"] });
      }
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card p-3">
      <Input aria-label="Change the plan in words" value={text} onValueChange={setText} disabled={!canEdit || words.isPending} maxLength={600} placeholder="Change the plan in words, for example “keep it under a set amount”" className="h-9 min-w-0 flex-1 rounded-md border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />
      <ActionButton variant="outline" price={price.quote?.peaks} disabled={!ready} data-agent-confirm={price.quote ? `Reads your sentence and changes this plan. Costs ${price.quote.peaks} Peaks.` : "Reads your sentence and changes this plan. Uses Peaks."} onClick={() => void apply()}>{words.isPending ? "Reading" : "Apply"}</ActionButton>
      {!canEdit && <p className="w-full text-micro text-muted-foreground">Changing a plan in words uses Peaks, so it takes an editor role. Change any part below by hand.</p>}
      {canEdit && price.quote === undefined && !price.loading && price.unavailable && <p role="status" className="w-full text-micro text-muted-foreground">The price could not be read just now, so this is off. Change any part below by hand.</p>}
      {done && <p role="status" className="w-full text-sm"><b>{done}</b> <span className="text-muted-foreground">Check the plan below. It is saved as you go.</span></p>}
      {question && <p role="status" className="w-full text-sm">{question} <span className="text-muted-foreground">You were not charged. Nothing was changed.</span></p>}
      {failure && <p role="alert" className="w-full text-sm text-destructive-on-tint">{failure}</p>}
    </div>
  );
}
