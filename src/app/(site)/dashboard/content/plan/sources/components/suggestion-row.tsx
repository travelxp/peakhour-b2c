"use client";

import { useState } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatusPill } from "@/components/console";
import { cn } from "@/lib/utils";
import { matchWords } from "../lib/source-view";
import { useSourceActions } from "../lib/use-source-actions";
import type { TrustedSource } from "../types";
import { TurnDownBox } from "./turn-down-box";

/** A suggested source: why it fits, how well, and two answers. "No thanks" asks why before it turns it down. `idPrefix` keeps ids unique when the same suggestion is in two places. */
export function SuggestionRow({ source, canChange, highlighted, idPrefix }: { source: TrustedSource; canChange: boolean; highlighted: boolean; idPrefix: string }) {
  const actions = useSourceActions(source);
  const [asking, setAsking] = useState(false);
  const match = matchWords(source.trustScore);
  const name = source.displayName;
  return (
    <div id={`${idPrefix}-${source._id}`} data-highlighted={highlighted ? "true" : undefined} className={cn("border-t first:border-t-0", highlighted && "bg-primary/5 ring-2 ring-inset ring-primary")}>
      <div className="flex flex-wrap items-center gap-3 px-4 py-3">
        <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-md border bg-muted/40 text-muted-foreground">
          <Sparkles className="size-4" />
        </span>
        <div className="min-w-0 flex-1 basis-56">
          <p className="text-sm font-semibold">Add “{name}”?</p>
          <p className="text-xs text-muted-foreground">{source.suggestedReason ?? source.identifier}</p>
        </div>
        <StatusPill tone={match.tone}>{match.label}</StatusPill>
        {canChange ? (
          <div className="flex gap-1">
            <Button size="sm" variant="outline" aria-label={`Add ${name}`} disabled={actions.busy} onClick={() => actions.add.mutate()}>
              {actions.add.isPending ? "Adding…" : "Add it"}
            </Button>
            <Button size="sm" variant="ghost" aria-label={`No thanks to ${name}`} aria-expanded={asking} disabled={actions.busy} onClick={() => setAsking(true)}>
              No thanks
            </Button>
          </div>
        ) : null}
      </div>
      {asking && canChange ? <TurnDownBox name={name} busy={actions.turnDown.isPending} onTurnDown={(r) => actions.turnDown.mutate(r)} onBack={() => setAsking(false)} /> : null}
    </div>
  );
}
