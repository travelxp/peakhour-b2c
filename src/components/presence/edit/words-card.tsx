"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useActionCost } from "@/components/dashboard/action-cost";
import { CREDITS_KEY } from "@/hooks/use-credits";
import { useEditCapabilities, usePresenceEditMutations, useSuggestDescription, useUncoveredWords } from "@/hooks/use-presence-edit";
import { actionCostShort } from "@/lib/action-cost";
import { errorWords, sentState, sentWords } from "@/lib/presence-edit";
import { preparedWords } from "@/lib/presence-extras";

/**
 * "Words you do not show up for" (free, no model): the search terms customers used that this listing's own text never says. The button writes a
 * suggested description around them. It is free (rate card at 0 since mongodb mig 4826, still attributed to the org); the button says what the rate card says (free, or a price if it is retuned), and it only ever fills a draft: nothing is sent
 * until the person presses Save, which is the same Save as the description form.
 */
export function WordsCard({ listingId, network, location, label }: { listingId: string; network: string; location?: string | undefined; label: string }) {
  const words = useUncoveredWords(location, network);
  const caps = useEditCapabilities();
  const cost = useActionCost("presenceDescriptionSuggest");
  const suggest = useSuggestDescription(listingId);
  const m = usePresenceEditMutations(listingId);
  const qc = useQueryClient();
  const [text, setText] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  if (words.isPending) return <Skeleton className="h-20 w-full" aria-label="Loading search words" />;
  if (words.isError) {
    return (
      <Card className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm" role="alert">
        <span>We could not read the words customers searched for just now. This is a problem loading them, not an empty list.</span>
        <Button size="sm" variant="outline" onClick={() => void words.refetch()}>Try again</Button>
      </Card>
    );
  }
  const data = words.data;
  if (data.state !== "ready") {
    return (
      <Card className="p-4 text-sm text-muted-foreground">
        <p className="font-medium text-foreground">Words you do not show up for</p>
        <p>{label} has not given us the words customers searched for yet. They appear here once it does.</p>
      </Card>
    );
  }
  const terms = data.terms ?? [];
  const price = actionCostShort(cost);
  // drawn "Suggest wording · free" (lower case); a priced row (a retuned rate card) still shows its Peaks
  const priceWord = cost.state === "free" ? "free" : price;
  const canSuggest = caps.data?.can.propose === true && price !== "";
  const canSend = caps.data?.can.approve === true;

  return (
    <Card className="space-y-3 p-4" data-testid="words-card">
      <div>
        <h2 className="text-base font-semibold">Words you do not show up for</h2>
        <p className="text-sm text-muted-foreground">Customers searched these on {label}, and your listing never says them.</p>
      </div>
      {terms.length === 0 ? (
        <p className="text-sm text-muted-foreground">Every word customers searched for is on your listing already.</p>
      ) : (
        <ul className="flex flex-col gap-1 text-sm">
          {terms.map((t) => (
            <li key={t.term} className="flex items-baseline justify-between gap-2">
              <span className="font-medium">{t.term}</span>
              <span className="text-muted-foreground">{t.searches} searches</span>
            </li>
          ))}
        </ul>
      )}
      {terms.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={!canSuggest || suggest.isPending}
            onClick={() => {
              setDone(null);
              suggest.mutate(network, {
                onSuccess: (r) => {
                  setText(r.suggestion);
                  void qc.invalidateQueries({ queryKey: [CREDITS_KEY] });
                },
              });
            }}
          >
            {suggest.isPending ? "Writing..." : `Suggest wording${priceWord ? ` · ${priceWord}` : ""}`}
          </Button>
          {caps.data && !caps.data.can.propose ? <span className="text-xs text-muted-foreground">Your role can look at this but not change it.</span> : null}
        </div>
      ) : null}
      {suggest.isError ? <p role="alert" className="text-sm text-destructive">{errorWords(suggest.error)}</p> : null}
      {text !== null ? (
        <div className="space-y-2 rounded-md border bg-muted/30 p-3">
          <label htmlFor="suggested-description" className="text-xs text-muted-foreground">Suggested description (you can edit it)</label>
          <textarea id="suggested-description" className="min-h-24 w-full rounded-md border bg-background p-2 text-sm" value={text} onChange={(e) => setText(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              disabled={m.propose.isPending || text.trim() === ""}
              onClick={() =>
                m.propose.mutate(
                  { listingId, network, changes: [{ field: "description", value: text.trim() }] },
                  { onSuccess: (r) => { const s = sentState(r.items); setDone(s.sent ? sentWords(label, s.held) : preparedWords(caps.data?.can, label, r.notChecked.length === 0)); } },
                )
              }
            >
              {m.propose.isPending ? "Sending..." : canSend ? `Save and send to ${label}` : "Send for approval"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setText(null)}>Discard</Button>
          </div>
          {m.propose.isError ? <p role="alert" className="text-sm text-destructive">{errorWords(m.propose.error)}</p> : null}
        </div>
      ) : null}
      {done ? <p role="status" className="text-sm">{done}</p> : null}
    </Card>
  );
}
