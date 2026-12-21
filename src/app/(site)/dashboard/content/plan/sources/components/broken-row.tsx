"use client";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { AlertTriangle } from "lucide-react";
import type { BrokenCard } from "../lib/source-view";
import { useSourceActions } from "../lib/use-source-actions";

/**
 * A source that stopped working, with its fix on the button: "Use the new address" when Peakhour found one, then "Try the old one again" (paused) or "Pause it" (still on, with trouble).
 * With no fix found the only honest button is the retry.
 */
export function BrokenRow({ card, canChange, highlighted }: { card: BrokenCard; canChange: boolean; highlighted: boolean }) {
  const { source } = card;
  const actions = useSourceActions(source);
  return (
    <div id={`needs-${source._id}`} data-highlighted={highlighted ? "true" : undefined} className={cn("flex flex-wrap items-center gap-3 border-t px-4 py-3 first:border-t-0", highlighted && "bg-primary/5 ring-2 ring-inset ring-primary")}>
      <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-md bg-warning/12 text-warning-on-tint">
        <AlertTriangle className="size-4" />
      </span>
      <div className="min-w-0 flex-1 basis-56">
        <p className="text-sm font-semibold">{card.title}</p>
        <p className="text-xs text-muted-foreground">{card.text}</p>
      </div>
      {canChange ? (
        <div className="flex flex-wrap gap-1">
          {card.fix ? (
            <Button size="sm" aria-label={`Use the new address for ${source.displayName}`} disabled={actions.busy} onClick={() => actions.useNewAddress.mutate()}>
              {actions.useNewAddress.isPending ? "Switching…" : "Use the new address"}
            </Button>
          ) : null}
          {card.paused ? (
            <Button size="sm" variant={card.fix ? "ghost" : "outline"} aria-label={`Try ${source.displayName} again`} disabled={actions.busy} onClick={() => actions.turnOn.mutate()}>
              {actions.turnOn.isPending ? "Trying…" : card.fix ? "Try the old one again" : "Try again"}
            </Button>
          ) : (
            <Button size="sm" variant="ghost" aria-label={`Pause ${source.displayName}`} disabled={actions.busy} onClick={() => actions.pause.mutate()}>
              {actions.pause.isPending ? "Pausing…" : "Pause it"}
            </Button>
          )}
        </div>
      ) : null}
    </div>
  );
}
