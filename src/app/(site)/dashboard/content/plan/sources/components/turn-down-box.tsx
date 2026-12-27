"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Segmented } from "./segmented";

export const TURN_DOWN_REASONS = ["Not about my trade", "I don't trust it", "A competitor", "Something else"] as const;

/** "Why not X?": the answer is saved with the source under Turned down (and teaches the suggestions). */
export function TurnDownBox({ name, busy, onTurnDown, onBack }: { name: string; busy: boolean; onTurnDown: (reason: string) => void; onBack: () => void }) {
  const [reason, setReason] = useState<string>(TURN_DOWN_REASONS[0]);
  return (
    <div role="group" aria-label={`Why not ${name}?`} className="flex flex-col gap-2 border-t bg-muted/30 px-4 py-3">
      <h3 className="font-display text-sm font-semibold">Why not “{name}”?</h3>
      <p className="text-sm text-muted-foreground">Your answer is saved with it under Turned down.</p>
      <Segmented label="Why not" value={reason} onChange={setReason} options={TURN_DOWN_REASONS.map((r) => ({ value: r, label: r }))} disabled={busy} />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={busy} onClick={() => onTurnDown(reason)}>
          {busy ? "Turning it down…" : "Turn it down"}
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={onBack}>
          Back
        </Button>
      </div>
    </div>
  );
}
