"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { usePatchRules, type MandatePatch, type RulesResponse } from "@/lib/api/growth-v2";
import { formatDate } from "@/lib/growth-v2-figure";
import { SENT_FOR_CONFIRMATION, patchErrorMessage } from "@/lib/growth-v2-rules";
import { useCanSpend } from "@/hooks/use-can-spend";
import { dialogWords } from "@/lib/growth-v2-role";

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
  build: () => MandatePatch | MandatePatch[] | { error: string } | undefined;
  onClose: () => void;
  /** Called once the link is sent, so a form can stop offering the same change while it waits for the code. */
  onSent?: () => void;
  submitLabel?: string;
  children: React.ReactNode;
}) {
  const [error, setError] = useState<string>();
  const patch = usePatchRules();
  const canSpend = useCanSpend();
  // Several changes (the Goals page's one Save) are sent in order; what the last answered, plus whether any needed the WhatsApp link, is what is said.
  const [many, setMany] = useState<{ sent: boolean; applied: boolean; none: boolean; error?: unknown } | undefined>();
  const sent = many ? many.sent : patch.isSuccess && patch.data.mandateChange !== undefined;
  const applied = many ? !many.sent && many.applied : patch.isSuccess && patch.data.mandateApplied !== undefined;
  // A 200 that started no change leaves nothing to wait for: say so rather than sit there looking dead.
  const notSent = many ? many.none && !many.sent && !many.applied : patch.isSuccess && !sent && !applied;
  const failed = many?.error !== undefined || patch.isError;
  const failure = many?.error !== undefined ? many.error : patch.error;
  const words = description ?? dialogWords(canSpend).description;
  const label = submitLabel ?? dialogWords(canSpend).label;

  function submit() {
    const p = build();
    if (p === undefined) return setError("Nothing is different from your plan.");
    if ("error" in p) return setError(p.error);
    setError(undefined);
    if (Array.isArray(p)) {
      void (async () => {
        let sentAny = false;
        let appliedAny = false;
        try {
          for (const one of p) {
            const r = await patch.mutateAsync({ mandate: one });
            if (r.mandateChange) sentAny = true;
            if (r.mandateApplied) appliedAny = true;
          }
          setMany({ sent: sentAny, applied: appliedAny, none: !sentAny && !appliedAny });
          if (sentAny || appliedAny) onSent?.();
        } catch (e) {
          // Earlier changes in the order may have gone through: the plan is read again, so the page shows what is true.
          setMany({ sent: sentAny, applied: appliedAny, none: false, error: e });
        }
      })();
      return;
    }
    patch.mutate({ mandate: p }, { onSuccess: (r) => (r.mandateChange || r.mandateApplied ? onSent?.() : undefined) });
  }

  return (
    <Dialog open onOpenChange={(o) => (o ? undefined : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{words}</DialogDescription>
        </DialogHeader>
        {(sent || applied) && !failed ? (
          <p role="status" className="rounded-lg border border-success/30 bg-success/10 p-3 text-sm">
            {applied ? APPLIED : SENT_FOR_CONFIRMATION}
          </p>
        ) : (
          <div className="grid gap-4">
            {children}
            {error || failed || notSent ? (
              <p role="alert" className="text-sm text-destructive-on-tint">
                {error ?? (notSent ? "The change was not sent. Check your WhatsApp number in Settings and try again." : patchErrorMessage(failure))}
              </p>
            ) : null}
          </div>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {(sent || applied) && !failed ? "Close" : "Cancel"}
          </Button>
          {(sent || applied) && !failed ? null : (
            <Button type="button" onClick={submit} disabled={patch.isPending || canSpend === undefined}>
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
