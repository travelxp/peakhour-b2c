"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmAction } from "@/components/console/confirm-action";
import { StatusPill } from "@/components/console/status-pill";
import { useLocale } from "@/hooks/use-locale";
import { useExtendTrial } from "@/hooks/use-dashboard-org";
import { useRoleAbilities } from "@/hooks/use-role-abilities";
import { ApiError } from "@/lib/api";
import { roleNote } from "@/lib/role-abilities";
import { useCancelProduct, type BillingSummary } from "@/hooks/use-billing-summary";
import type { SubscriptionCardView } from "@/lib/api/billing-settings";
import { changeLabel, includesLine, priceLine, renewalText, safeMoney, statusPill, trialNote } from "@/lib/subscription-copy";
import { lineCostText } from "@/lib/billing-terms";

const DATE: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };

/**
 * The Subscription card (Settings > Billing, as drawn): the name and price in the subscription's own billing currency, what it includes, when it renews, the
 * trial note, the add-ons and Change subscription. A Shopify-billed subscription says so and offers no change: Shopify owns it. Cancel subscription is the page's
 * own button (it sits beside Save, as drawn).
 */
export function SubscriptionCard({
  card,
  summary,
  selfServeExtensionUsed,
  onChange,
  onChanged,
  approved,
}: {
  card: SubscriptionCardView;
  summary: BillingSummary | undefined;
  selfServeExtensionUsed: boolean;
  /** Opens the existing subscription chooser. */
  onChange: () => void;
  /** After an add-on cancel: refresh every billing read together. */
  onChanged: () => void;
  /** An approved price change that has not started: the line it replaces is set to end on that day, which is a handover and not a cancel. */
  approved?: { productKey: string };
}) {
  const { formatDateOrNull, formatNumber } = useLocale();
  const date = (iso: string | null | undefined) => formatDateOrNull(iso, DATE);
  // never throws on a missing or odd currency: it falls back to "<code> <amount>", or the bare number
  const money = (amount: number, currency: string) => safeMoney(amount, currency, formatNumber);
  const { plan } = card;
  // ★AN APPROVED CHANGE IS NOT AN ENDING PLAN (a cancel would have dropped the approval): no "does not renew". The notice above says the new price and its day.
  const handover = !!approved && !!card.cancelProductKey && approved.productKey === card.cancelProductKey && (!!plan.endsAt || plan.cancelAtPeriodEnd);
  const shown = handover ? { ...plan, endsAt: null, cancelAtPeriodEnd: false } : plan;
  const pill = statusPill(shown);
  const includes = includesLine(card.includes, (n) => formatNumber(n));
  const renews = renewalText(shown, date);
  const note = trialNote(card, date);
  const shopify = card.billedBy === "shopify";
  const extend = useExtendTrial();
  const cancelAddOn = useCancelProduct();
  const abilities = useRoleAbilities();
  const addOnRoleNote = roleNote(abilities, "manage", "cancel an add-on");
  const [addOn, setAddOn] = useState<{ productKey: string; name: string } | null>(null);
  // ★A LINE IS ITS PRODUCT AND ITS END: during a change the ending line and its replacement share a productKey, and keyed by the product alone the ending line shows the replacement's price
  const lineOf = (p: { productKey: string | null; endsAt?: string | null }) => `${p.productKey ?? ""}|${p.endsAt ?? ""}`;
  const priceByKey = new Map((summary?.products ?? []).map((p) => [lineOf(p), p]));

  const extendTrial = () =>
    extend.mutate(undefined, {
      onSuccess: (res) => toast.success(`Trial extended by ${res.addedDays} days`, { description: date(res.trialEndsAt) ? `New end date: ${date(res.trialEndsAt)}` : undefined }),
      onError: (err: ApiError) => {
        if (err.code === "EXTENSION_ALREADY_USED") toast.error("Extension already used", { description: "Reach out to hello@peakhour.ai for further help." });
        else if (err.code === "NOT_TRIALING") toast.error("Trial ended", { description: "Contact hello@peakhour.ai to discuss next steps." });
        else if (err.code === "EXTENSION_RACE") toast.info("State changed", { description: "Refreshing the latest trial state…" });
        else toast.error("Could not extend trial", { description: err.message ?? "Try again or contact support." });
      },
    });

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between gap-2">
        <CardTitle>Subscription</CardTitle>
        <span className="flex items-center gap-2">
          {shopify ? <StatusPill tone="info">Billed by Shopify</StatusPill> : null}
          <StatusPill tone={pill.tone}>{pill.label}</StatusPill>
        </span>
      </CardHeader>
      <CardContent className="grid gap-3">
        {plan.status === "none" ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">You have no subscription. Choose one to keep using Peakhour. Your data and settings are kept.</p>
            <Button size="sm" onClick={onChange}>{changeLabel(plan)}</Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold">{priceLine(plan, money)}</p>
              <p className="text-xs text-muted-foreground">{[includes, renews].filter(Boolean).join(" · ") || "Nothing more is stated for it yet."}</p>
            </div>
            {shopify ? null : (
              <Button size="sm" variant="outline" onClick={onChange}>
                {changeLabel(plan)}
              </Button>
            )}
          </div>
        )}
        {shopify ? (
          <p className="text-xs text-muted-foreground">
            Shopify bills this subscription, so you change or cancel it in your Shopify admin. Peaks packs are still bought here, on peakhour.ai: <Link href="/dashboard/peaks" className="underline underline-offset-2">Buy Peaks</Link>.
          </p>
        ) : null}
        {note ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">{note}</p>
            {plan.status === "trial" && !selfServeExtensionUsed ? (
              <Button size="sm" variant="outline" disabled={extend.isPending} onClick={extendTrial}>
                {extend.isPending ? "Extending…" : "Extend trial 7 days"}
              </Button>
            ) : null}
          </div>
        ) : null}
        {/* India (RBI): a bigger COMBINED debit changes what the buyer has to do each cycle. Said before the charge, not after it fails. */}
        {summary?.collectionTier === "afa" ? (
          <p className="text-xs text-warning-on-tint">Your bank will ask you to approve each renewal, because the combined amount is above the limit for automatic payments in India.</p>
        ) : summary?.collectionTier === "invoice" ? (
          <p className="text-xs text-warning-on-tint">This total is above the limit for automatic payments in India, so we&rsquo;ll email you an invoice to pay each cycle.</p>
        ) : null}
        <div className="grid gap-1">
          <p className="text-sm font-medium">Add-ons</p>
          {card.addOns.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              None. Extra Drive storage is paid in Peaks, see <Link href="/dashboard/drive" className="underline underline-offset-2">Drive</Link>.
            </p>
          ) : (
            <>
              <ul className="grid gap-1.5">
                {card.addOns.map((a) => {
                  const priced = priceByKey.get(lineOf(a));
                  const cost = lineCostText(priced, (amount) => money(amount, priced?.currency ?? ""));
                  const endsOn = a.endsAt && a.productKey !== approved?.productKey ? date(a.endsAt) : null;
                  const ending = endsOn ? `ends ${endsOn}` : null;
                  return (
                    <li key={lineOf(a) + "|" + a.name} className="flex items-center justify-between gap-2 text-sm">
                      <span>
                        {a.name}
                        <span className="block text-xs text-muted-foreground">{[cost, ending].filter(Boolean).join(" · ")}</span>
                      </span>
                      {/* an add-on Shopify bills is cancelled in the Shopify admin (the line above says so), never from here; one Peakhour bills can be cancelled here even on a Shopify-billed plan */}
                      {a.productKey && !a.endsAt && a.billedBy !== "shopify" ? (
                        <Button size="sm" variant="ghost" disabled={cancelAddOn.isPending || addOnRoleNote !== null} title={addOnRoleNote ?? undefined} onClick={() => setAddOn({ productKey: a.productKey!, name: a.name })}>
                          Cancel
                        </Button>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
              <p className="text-xs text-muted-foreground">
                Extra Drive storage is paid in Peaks, see <Link href="/dashboard/drive" className="underline underline-offset-2">Drive</Link>.
              </p>
            </>
          )}
        </div>
      </CardContent>

      <ConfirmAction
        open={addOn !== null}
        onOpenChange={(o) => {
          if (!o) setAddOn(null);
        }}
        title={addOn ? `Cancel ${addOn.name}?` : "Cancel add-on?"}
        what="You keep it until the end of the period you have paid for, and your monthly total drops."
        stops="At the end of the current period"
        cost="Nothing more is charged for it after that."
        destructive
        confirmLabel="Yes, cancel it"
        cancelLabel="Not now"
        onConfirm={() => {
          if (!addOn) return;
          const { productKey, name } = addOn;
          cancelAddOn.mutate(productKey, {
            onSuccess: () => {
              toast.success(`${name} cancelled`, { description: "Your subscription and monthly total have been updated." });
              onChanged();
            },
            // The api refuses a Shopify-billed line on purpose: its message tells the merchant WHERE to cancel.
            onError: (err: Error) => toast.error("Couldn't cancel", { description: err.message ?? "Please try again or contact support." }),
          });
        }}
      />
    </Card>
  );
}
