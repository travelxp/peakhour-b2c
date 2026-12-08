"use client";

import * as React from "react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { priceLabel, type ConsolePrice } from "./price";

/** Words for the cost line: a Peaks price, or a string you built (ad spend "₹2,500 ad spend", "billed by Meta"). Exported for tests. */
export function costText(cost: ConsolePrice | string | undefined): string | undefined {
  if (cost === undefined) return undefined;
  if (typeof cost === "string") return cost;
  const l = priceLabel(cost);
  return l.startsWith("· ") ? l.slice(2) : l;
}

export interface ConfirmActionProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The question: "Stop all of Peakhour's work?" */
  title: string;
  /** What happens, one sentence. */
  what: string;
  /** Where it happens ("On Instagram and Facebook"). */
  where?: string;
  /** When it stops or how to undo it ("Runs until you pause it, or 31 Dec"). */
  stops?: string;
  /** What it costs: a Peaks price (number, 0, `{upTo}`) or your own string for ad spend or provider fees. Omit only when nothing is spent. */
  cost?: ConsolePrice | string;
  /** The primary verb ("Yes, spend ₹2,500", "Publish", "Stop everything"). */
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
  /** Red primary button, for stops. */
  destructive?: boolean;
  /** Render the prototype's `.confirm` card in the page instead of a dialog. */
  inline?: boolean;
  pending?: boolean;
}

function Facts({ what, where, stops, cost }: Pick<ConfirmActionProps, "what" | "where" | "stops" | "cost">) {
  const c = costText(cost);
  return (
    <dl className="grid gap-1 text-sm">
      <div><dt className="inline font-semibold">What happens: </dt><dd className="inline">{what}</dd></div>
      {where && <div><dt className="inline font-semibold">Where: </dt><dd className="inline">{where}</dd></div>}
      {stops && <div><dt className="inline font-semibold">When it stops: </dt><dd className="inline">{stops}</dd></div>}
      {c && <div><dt className="inline font-semibold">Cost: </dt><dd className="inline">{c}</dd></div>}
    </dl>
  );
}

/**
 * The confirm before anything that stops work, spends, publishes, sends to customers or raises autonomy (rule E4).
 * Shows the question, what happens, where, when it stops and the cost, then the primary verb and Cancel.
 * Default is an alert dialog; `inline` renders the in-page card. `onConfirm` runs on the primary verb, and the dialog closes after it.
 * Example: `<ConfirmAction open={o} onOpenChange={setO} title="Send to 120 shoppers?" what="..." cost="Billed by Meta, about ₹360" confirmLabel="Send" onConfirm={send} />`
 */
export function ConfirmAction(props: ConfirmActionProps) {
  const { open, onOpenChange, title, what, where, stops, cost, confirmLabel, cancelLabel = "Cancel", onConfirm, destructive, inline, pending } = props;
  if (inline) {
    if (!open) return null;
    return (
      <div role="group" aria-label={title} data-slot="confirm-action" className="flex flex-col gap-2 rounded-lg border border-primary bg-card px-4 py-3.5 shadow-lg">
        <h3 className="font-display text-[0.9375rem] font-semibold">{title}</h3>
        <Facts what={what} where={where} stops={stops} cost={cost} />
        <div className="flex flex-wrap gap-1.5">
          <Button variant={destructive ? "destructive" : "default"} size="sm" disabled={pending} onClick={() => { onConfirm(); onOpenChange(false); }}>{confirmLabel}</Button>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>{cancelLabel}</Button>
        </div>
      </div>
    );
  }
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent data-slot="confirm-action">
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div><Facts what={what} where={where} stops={stops} cost={cost} /></div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{cancelLabel}</AlertDialogCancel>
          <AlertDialogAction disabled={pending} className={cn(destructive && "bg-destructive text-white hover:bg-destructive/90")} onClick={onConfirm}>{confirmLabel}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
