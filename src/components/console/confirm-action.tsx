"use client";

import * as React from "react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { priceLabel, type ConsolePrice } from "./price";
import { PeaksText } from "@/components/peaks/peaks-text";

// Loaded only when a dialog asks for typing, so the ui-sdk input is not in every page that has a confirm.
const TypeToConfirmInput = React.lazy(() => import("./type-to-confirm-input"));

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
  /** Studio: put the Peaks icon before the amounts in the cost line. */
  peaksIcon?: boolean;
  /** The primary verb ("Yes, spend ₹2,500", "Publish", "Stop everything"). */
  confirmLabel: string;
  cancelLabel?: string;
  /** `typed` is what was typed when `typeToConfirm` is set. */
  onConfirm: (typed?: string) => void;
  /** Red primary button, for stops. */
  destructive?: boolean;
  /** Render the prototype's `.confirm` card in the page instead of a dialog. */
  inline?: boolean;
  pending?: boolean;
  /** For what cannot be undone: the exact words the person must type before the primary verb works (a campaign's name). Exact, spaces at the ends aside. */
  typeToConfirm?: string;
  /** A choice that belongs to the question (a tick box): drawn under the facts, in the dialog or the inline card. */
  extra?: React.ReactNode;
  /** Puts focus somewhere when the dialog closes (the caller's button may be gone or busy). Omitted: the dialog's own behaviour. */
  onCloseFocus?: () => void;
}

function Facts({ what, where, stops, cost, peaksIcon }: Pick<ConfirmActionProps, "what" | "where" | "stops" | "cost" | "peaksIcon">) {
  const c = costText(cost);
  return (
    <dl className="grid gap-1 text-sm">
      <div><dt className="inline font-semibold">What happens: </dt><dd className="inline">{what}</dd></div>
      {where && <div><dt className="inline font-semibold">Where: </dt><dd className="inline">{where}</dd></div>}
      {stops && <div><dt className="inline font-semibold">When it stops: </dt><dd className="inline">{stops}</dd></div>}
      {c && <div><dt className="inline font-semibold">Cost: </dt><dd className="inline">{peaksIcon ? <PeaksText>{c}</PeaksText> : c}</dd></div>}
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
  const { open, onOpenChange, title, what, where, stops, cost, confirmLabel, cancelLabel = "Cancel", onConfirm, destructive, inline, pending, typeToConfirm } = props;
  const [typed, setTyped] = React.useState("");
  // A typed name is for this one question: it never carries over to the next time the dialog opens.
  React.useEffect(() => { if (!open) setTyped(""); }, [open]);
  // An empty `typeToConfirm` means nothing to type.
  const needsTyping = typeToConfirm !== undefined && typeToConfirm.trim() !== "";
  const unconfirmed = needsTyping && (typed.trim() === "" || typed.trim() !== typeToConfirm.trim());
  const typing = !needsTyping ? null : (
    <label className="mt-2 grid gap-1 text-sm">
      <span>Type <b>{typeToConfirm}</b> to confirm</span>
      <React.Suspense fallback={<div className="h-8" />}><TypeToConfirmInput name={typeToConfirm} value={typed} onChange={setTyped} /></React.Suspense>
    </label>
  );
  if (inline) {
    if (!open) return null;
    return (
      <div role="group" aria-label={title} data-slot="confirm-action" className="flex flex-col gap-2 rounded-lg border border-primary bg-card px-4 py-3.5 shadow-lg">
        <h3 className="font-display text-[0.9375rem] font-semibold">{title}</h3>
        <Facts what={what} where={where} stops={stops} cost={cost} peaksIcon={props.peaksIcon} />
        {typing}
        {props.extra}
        <div className="flex flex-wrap gap-1.5">
          <Button variant={destructive ? "destructive" : "default"} size="sm" disabled={pending || unconfirmed} onClick={() => { onConfirm(needsTyping ? typed.trim() : undefined); onOpenChange(false); }}>{confirmLabel}</Button>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>{cancelLabel}</Button>
        </div>
      </div>
    );
  }
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent data-slot="confirm-action" {...(props.onCloseFocus ? { onCloseAutoFocus: (e: Event) => { e.preventDefault(); props.onCloseFocus?.(); } } : {})}>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div><Facts what={what} where={where} stops={stops} cost={cost} peaksIcon={props.peaksIcon} />{typing}</div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        {/* a choice is a control with its own label, not part of the description a screen reader reads as one sentence */}
        {props.extra}
        <AlertDialogFooter>
          <AlertDialogCancel>{cancelLabel}</AlertDialogCancel>
          <AlertDialogAction disabled={pending || unconfirmed} className={cn(destructive && "bg-destructive text-white hover:bg-destructive/90")} onClick={() => onConfirm(needsTyping ? typed.trim() : undefined)}>{confirmLabel}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
