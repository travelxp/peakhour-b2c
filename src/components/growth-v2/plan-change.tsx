"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { usePatchRules, type MandatePatch, type RulesResponse } from "@/lib/api/growth-v2";
import { formatDate } from "@/lib/growth-v2-figure";
import { SENT_FOR_CONFIRMATION, patchErrorMessage } from "@/lib/growth-v2-rules";
import { useCanSpend } from "@/hooks/use-can-spend";

/**
 * A change to the plan (plan 2.1; PL-3's Goals page and the Guardrails ceiling). ONE flow for every plan change: the form builds a
 * `mandate` patch and `PATCH /rules` sends it. GM-3: for an owner or admin, saving IS the confirmation, so the change applies at once
 * and the dialog says so; anyone else's is stored pending with a link to their WhatsApp, and nothing changes until they open the link
 * and enter the code (`/growth/confirm/[token]`).
 */
export function PlanChangeDialog({
  title,
  description,
  build,
  onClose,
  onSent,
  submitLabel,
  children,
}: {
  title: string;
  description?: string;
  /** The patch the form says, a sentence when it cannot be sent, or undefined when nothing changed. */
  build: () => MandatePatch | { error: string } | undefined;
  onClose: () => void;
  /** Called once the link is sent, so a form can stop offering the same change while it waits for the code. */
  onSent?: () => void;
  submitLabel?: string;
  children: React.ReactNode;
}) {
  const [error, setError] = useState<string>();
  const patch = usePatchRules();
  const canSpend = useCanSpend();
  const sent = patch.isSuccess && patch.data.mandateChange !== undefined;
  const applied = patch.isSuccess && patch.data.mandateApplied !== undefined;
  // A 200 that started no change leaves nothing to wait for: say so rather than sit there looking dead.
  const notSent = patch.isSuccess && !sent && !applied;
  const words = description ?? (canSpend ? "Your plan changes as soon as you save." : "We send a link to your WhatsApp. Your plan changes only when you open it and enter the code.");
  const label = submitLabel ?? (canSpend ? "Save change" : "Send for confirmation");

  function submit() {
    const p = build();
    if (p === undefined) return setError("Nothing is different from your plan.");
    if ("error" in p) return setError(p.error);
    setError(undefined);
    patch.mutate({ mandate: p }, { onSuccess: (r) => (r.mandateChange || r.mandateApplied ? onSent?.() : undefined) });
  }

  return (
    <Dialog open onOpenChange={(o) => (o ? undefined : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{words}</DialogDescription>
        </DialogHeader>
        {sent || applied ? (
          <p role="status" className="rounded-lg border border-success/30 bg-success/10 p-3 text-sm">
            {applied ? APPLIED : SENT_FOR_CONFIRMATION}
          </p>
        ) : (
          <div className="grid gap-4">
            {children}
            {error || patch.isError || notSent ? (
              <p role="alert" className="text-sm text-destructive-on-tint">
                {error ?? (notSent ? "The change was not sent. Check your WhatsApp number in Settings and try again." : patchErrorMessage(patch.error))}
              </p>
            ) : null}
          </div>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {sent || applied ? "Close" : "Cancel"}
          </Button>
          {sent || applied ? null : (
            <Button type="button" onClick={submit} disabled={patch.isPending}>
              {label}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Shown once an owner or admin's change is saved: it is already in the plan. */
const APPLIED = "Saved. Your plan now says this.";

/** A plan change waiting for its link and code; the same note on Guardrails and Goals. */
export function PendingChangeNote({ change }: { change: NonNullable<RulesResponse["pendingChange"]> }) {
  return (
    <div role="status" className="rounded-lg border border-warning/30 bg-warning/10 p-4 text-sm">
      <b>A change is waiting for your confirmation.</b>
      <p className="mt-0.5">{change.summary}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">Until you confirm it, your plan is exactly as it was. The request expires on {formatDate(change.expiresAt)}.</p>
    </div>
  );
}
