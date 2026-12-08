"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/console/confirm-action";
import { useDecideRecommendation, type Recommendation } from "@/hooks/use-commerce-recommendations";
import { useCommerceAccess } from "@/hooks/use-can-decide-prices";
import { DECIDER_REASON, ROLE_NOTICE, SAFETY_REASON, approvalFailure, approvalToast, rejectReason } from "@/lib/commerce-decide";

/** Recommendation types that change a live price (the Pricer's). Approving one asks first (rule E4). */
export const PRICE_REC_TYPES = new Set(["dead_stock_recovery", "aov_increase", "margin_protect"]);

/**
 * The Approve button for a Commerce recommendation. A price change asks first (what changes, where, how to undo, cost); stock and
 * listing recommendations approve straight away. One component so Commerce home and Pricing cannot disagree.
 */
export function ApproveRecButton({ rec, decide }: { rec: Recommendation; decide: ReturnType<typeof useDecideRecommendation> }) {
  const [open, setOpen] = useState(false);
  const { canDecide } = useCommerceAccess();
  const busy = decide.isPending && decide.variables?.id === rec.id;
  const isPrice = PRICE_REC_TYPES.has(rec.type);
  const run = () =>
    decide.mutate(
      { id: rec.id, decision: "approve" },
      {
        // The api says what the approval really did; a promotion that was only recorded is not announced as set up.
        onSuccess: (answer) => {
          const t = approvalToast(answer);
          if (t.tone === "success") toast.success(t.title, { description: t.description });
          else toast.info(t.title, { description: t.description });
        },
        onError: (e) => toast.error("Couldn't approve that.", { description: approvalFailure(e) }),
      },
    );
  return (
    <>
      <Button size="sm" disabled={busy || !canDecide} title={canDecide ? undefined : DECIDER_REASON} onClick={() => (isPrice ? setOpen(true) : run())}>Approve</Button>
      {isPrice && (
        <ConfirmAction
          open={open}
          onOpenChange={setOpen}
          title="Approve this price change?"
          what={`${rec.title}${rec.suggestedDiscount ? `, ${rec.suggestedDiscount}% off` : ""}. Shoppers see the new prices on your store.`}
          where="On your store"
          stops="Peakhour reviews it weekly. You can undo any change from Activity."
          cost="No Peaks are used"
          confirmLabel="Approve"
          onConfirm={run}
          pending={busy}
        />
      )}
    </>
  );
}

/** The one line under a locked row. It shows only when the role is known and may not decide; while the role loads nothing is locked. */
export function RoleNotice() {
  const { canDecide } = useCommerceAccess();
  return canDecide ? null : <p data-slot="role-notice" className="basis-full text-micro text-muted-foreground">{ROLE_NOTICE}</p>;
}

/**
 * The "Not now" button: a safety action, so an editor or above may press it. `withReason` opens the optional "why not" box (200 characters)
 * so the api records the reason; without it the press dismisses at once.
 */
export function RejectRecButton({ rec, decide, withReason = false, doneText }: { rec: Recommendation; decide: ReturnType<typeof useDecideRecommendation>; withReason?: boolean; doneText?: string }) {
  const { canAct } = useCommerceAccess();
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const busy = decide.isPending && decide.variables?.id === rec.id;
  const run = (why?: string) =>
    decide.mutate(
      { id: rec.id, decision: "reject", reason: why },
      {
        onSuccess: doneText ? () => toast.success(doneText) : undefined,
        onError: () => toast.error("Couldn't update that.", { description: "Nothing was changed. Try again." }),
      },
    );
  return (
    <>
      <Button size="sm" variant="outline" disabled={busy || !canAct} title={canAct ? undefined : SAFETY_REASON} onClick={() => (withReason ? setAsking((v) => !v) : run())}>
        Not now
      </Button>
      {withReason && asking && canAct ? (
        <div className="flex basis-full flex-col gap-2">
          <label htmlFor={`reject-${rec.id}`} className="text-micro text-muted-foreground">Why not? (optional) It helps Peakhour suggest better next time.</label>
          <textarea
            id={`reject-${rec.id}`}
            value={reason}
            maxLength={200}
            rows={2}
            onChange={(e) => setReason(e.target.value)}
            className="w-full rounded-md border bg-background px-2 py-1 text-sm"
          />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setAsking(false)}>Cancel</Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => { run(rejectReason(reason)); setAsking(false); setReason(""); }}>Reject</Button>
          </div>
        </div>
      ) : null}
    </>
  );
}
