"use client";

import dynamic from "next/dynamic";
import { useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { PeaksText } from "@/components/peaks/peaks-text";
import { Button } from "@/components/ui/button";
import type { CheckoutResult } from "@/components/upgrade/payment-modal";
import { PaymentModal } from "@/components/upgrade/payment-modal-lazy";
import { useAwaitingProvider } from "@/hooks/use-price-change";
import { useRoleAbilities } from "@/hooks/use-role-abilities";
import { useSeenWhenVisible } from "@/hooks/use-seen-when-visible";
import { api, ApiError } from "@/lib/api";
import { chunkOr, ChunkFailedDialog } from "@/lib/lazy-chunk";
import { onePress } from "@/lib/one-press";
import { approvalClosed, approvalDone, approvalReturned, approvalStarted } from "@/lib/price-approval-return";
import { cancelAvoids, changeLines, type MerchantPriceChange } from "@/lib/price-change";
import { onlyOwnerOrAdmin } from "@/lib/role-abilities";

// opened by a click, so it is fetched then
const Compare = dynamic(chunkOr(() => import("./price-change-compare").then((m) => m.PriceChangeCompare), ChunkFailedDialog), { ssr: false });

/** The page's own "Cancel subscription", offered beside a change that cancelling avoids. */
export interface CancelOffer {
  productKey: string;
  label: string;
  open: () => void;
}

/**
 * "What the merchant sees", on Home and on the plan page (owner-approved 2026-12-30). The words are the api's. "Approve the new price" shows only when the api
 * says it can be approved now, and only to an owner or admin; it opens what checkout returns and approves nothing by itself.
 */
export function PriceChangeNotice({ change, cancel, onChanged }: { change: MerchantPriceChange; cancel?: CancelOffer; onChanged: () => void }) {
  const titleId = useId();
  const seenRef = useSeenWhenVisible(change.id, change.seen, onChanged);
  const { canManage } = useRoleAbilities();
  const waiting = useAwaitingProvider(change);
  const [comparing, setComparing] = useState(false);
  const [checkout, setCheckout] = useState<CheckoutResult | null>(null);
  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [invoiced, setInvoiced] = useState(false);
  const [press] = useState(onePress);
  useEffect(() => {
    if (change.state === "approved") approvalDone(change.id);
  }, [change.id, change.state]);

  const askable = change.needsApproval && !waiting && !invoiced;
  // a plan Shopify bills is approved in Shopify's own admin; the api refuses it from here with these words
  const inShopify = change.rail === "shopify";
  const canPress = askable && change.canApproveNow && canManage === true && !inShopify;
  const offerCancel = !!cancel && cancel.productKey === change.productKey && cancelAvoids(change);

  const approve = async () => {
    // one checkout at a time: a second click never starts another
    if (checkout || !press.take()) return;
    setStarting(true);
    setProblem(null);
    try {
      const res = await api.post<CheckoutResult | { mode: string }>(`/v1/billing/price-change/${encodeURIComponent(change.id)}/approve`, {});
      if ("gateway" in res) {
        approvalStarted(change.id);
        setCheckout(res);
      } else if (res.mode === "invoice_required") {
        setInvoiced(true);
      }
    } catch (e) {
      const message = e instanceof ApiError && e.message ? e.message : "Couldn't start checkout";
      setProblem(message);
      // the notice goes with the change, so this one is also said where it stays
      if (e instanceof ApiError && e.code === "NOT_FOUND") toast.error(message);
      // what was offered is no longer so (approved already, too close, gone): read it again
      onChanged();
    } finally {
      setStarting(false);
      press.release();
    }
  };

  return (
    <section ref={seenRef} data-slot="price-change" aria-labelledby={titleId} className="grid gap-2 rounded-xl border bg-card p-3.5 text-sm">
      <h2 id={titleId} className="font-semibold">{change.headline}</h2>
      <p>{change.today}</p>
      {changeLines(change).map((line) => (
        <p key={line} className="text-xs text-muted-foreground">
          <PeaksText>{line}</PeaksText>
        </p>
      ))}
      {waiting ? (
        <p role="status" className="text-xs font-medium">Waiting for the payment provider to confirm</p>
      ) : invoiced ? (
        <p role="status" className="text-xs font-medium">This plan is billed by invoice. We&rsquo;ll email you an invoice to pay.</p>
      ) : change.approvalText ? (
        <p className="text-xs text-muted-foreground">{change.approvalText}</p>
      ) : null}
      {askable && inShopify ? <p className="text-xs text-muted-foreground">Approve this price from Peakhour in your Shopify admin.</p> : null}
      {askable && !inShopify && canManage === false ? <p className="text-xs text-muted-foreground">{onlyOwnerOrAdmin("approve the new price")}</p> : null}
      {problem ? <p role="alert" className="text-xs text-destructive">{problem}</p> : null}
      <div className="flex flex-wrap items-center gap-2">
        {canPress ? (
          <Button size="sm" disabled={starting || !!checkout} onClick={() => void approve()}>
            {starting ? "Starting…" : change.buttonLabel}
          </Button>
        ) : null}
        <Button size="sm" variant="outline" onClick={() => setComparing(true)}>
          See what changes
        </Button>
        {offerCancel ? (
          <Button size="sm" variant="ghost" onClick={cancel.open}>
            {cancel.label}
          </Button>
        ) : null}
      </div>
      {comparing ? (
        <Compare
          change={change}
          open={comparing}
          onOpenChange={setComparing}
          cancel={offerCancel ? { ...cancel, open: () => { setComparing(false); cancel.open(); } } : undefined}
        />
      ) : null}
      <PaymentModal
        checkout={checkout}
        onOpenChange={(open) => {
          if (open) return;
          approvalClosed(change.id);
          setCheckout(null);
        }}
        onSuccess={() => {
          approvalReturned(change.id);
          setCheckout(null);
          onChanged();
        }}
      />
    </section>
  );
}
