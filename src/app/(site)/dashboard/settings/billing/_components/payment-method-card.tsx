"use client";

import { CreditCard } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorState } from "@/components/console/page-states";
import { ApiError } from "@/lib/api";
import { cardParts, usePaymentMethod, useReplacePaymentMethod } from "@/lib/api/payment-method";

/**
 * Payment method (Settings > Billing, as drawn): the card, what it is used for and Replace. The card is typed at the rail's own page, never here; which rail it is
 * is the api's business, so nothing here branches on a rail's name. A Shopify-billed subscription is paid on the Shopify bill: the card is for Peaks packs.
 */
export function PaymentMethodCard({ fallbackGateway, fallbackStatus, shopify }: { fallbackGateway: string | null; fallbackStatus: string | null; shopify: boolean }) {
  const q = usePaymentMethod();
  const replace = useReplacePaymentMethod();
  const v = q.data;
  const parts = cardParts(v?.card ?? null);
  const gateway = v?.method?.gateway ?? fallbackGateway;
  const status = v?.method?.status ?? fallbackStatus;
  const usedFor = shopify ? "used for Peaks packs; your subscription is on your Shopify bill" : "used for the subscription and Peaks packs";
  return (
    <Card>
      <CardHeader>
        <CardTitle>Payment method</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3">
        {parts ? (
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <CreditCard aria-hidden className="h-5 w-5 text-muted-foreground" />
              <div>
                <p className="text-sm font-semibold">{parts.title}</p>
                <p className="text-xs text-muted-foreground">{[parts.expires, usedFor].filter(Boolean).join(" · ")}</p>
              </div>
            </div>
            {v?.canReplace ? <ReplaceButton pending={replace.isPending} onClick={() => replace.mutate(undefined, { onSuccess: (r) => { window.location.assign(r.url); }, onError: (e) => toast.error(e instanceof ApiError ? e.message : "Could not open the payment method page.") })} /> : null}
          </div>
        ) : q.isError && !gateway ? (
          <ErrorState what="your saved payment method" onRetry={() => void q.refetch()} />
        ) : (
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              {gateway ? `Paid through ${gateway}${status ? ` (${status})` : ""}.` : shopify ? "Your subscription is on your Shopify bill. No card is saved for Peaks packs yet." : "No payment method is saved yet."}
            </p>
            {v?.canReplace ? <ReplaceButton pending={replace.isPending} onClick={() => replace.mutate(undefined, { onSuccess: (r) => { window.location.assign(r.url); }, onError: (e) => toast.error(e instanceof ApiError ? e.message : "Could not open the payment method page.") })} /> : null}
          </div>
        )}
        {v?.reason && !parts ? <p className="text-xs text-muted-foreground">{v.reason}</p> : null}
        {q.isError || (v && !v.canReplace) ? (
          <p className="text-xs text-muted-foreground">
            To change it, <a className="underline underline-offset-2" href="mailto:hello@peakhour.ai">contact support</a>.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

function ReplaceButton({ pending, onClick }: { pending: boolean; onClick: () => void }) {
  return (
    <Button size="sm" variant="outline" disabled={pending} onClick={onClick}>
      {pending ? "Opening…" : "Replace"}
    </Button>
  );
}
