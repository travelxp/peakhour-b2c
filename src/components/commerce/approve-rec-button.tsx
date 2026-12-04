"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/console/confirm-action";
import { useDecideRecommendation, type Recommendation } from "@/hooks/use-commerce-recommendations";

/** Recommendation types that change a live price (the Pricer's). Approving one asks first (rule E4). */
export const PRICE_REC_TYPES = new Set(["dead_stock_recovery", "aov_increase", "margin_protect"]);

/**
 * The Approve button for a Commerce recommendation. A price change asks first (what changes, where, how to undo, cost); stock and
 * listing recommendations approve straight away. One component so Commerce home and Pricing cannot disagree.
 */
export function ApproveRecButton({ rec, decide, doneText = "Approved" }: { rec: Recommendation; decide: ReturnType<typeof useDecideRecommendation>; doneText?: string }) {
  const [open, setOpen] = useState(false);
  const busy = decide.isPending && decide.variables?.id === rec.id;
  const isPrice = PRICE_REC_TYPES.has(rec.type);
  const run = () =>
    decide.mutate(
      { id: rec.id, decision: "approve" },
      {
        onSuccess: () => toast.success(doneText),
        onError: () => toast.error("Couldn't approve that.", { description: "Nothing was changed. Try again." }),
      },
    );
  return (
    <>
      <Button size="sm" disabled={busy} onClick={() => (isPrice ? setOpen(true) : run())}>Approve</Button>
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
