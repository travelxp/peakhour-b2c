"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LoadingState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { isNoStore } from "@/components/commerce/commerce-states";
import { useCommerceAccess } from "@/hooks/use-can-decide-prices";
import { usePaymentFee, useSetPaymentFee, type PaymentFeeView } from "@/hooks/use-payment-fee";
import { parsePaymentFeeInput, writeFailureSentence } from "@/lib/commerce-settings-words";
import { formatMoney } from "@/lib/growth-v2-figure";
import { fmtNum } from "@/lib/number-format";
import { useLocale } from "@/hooks/use-locale";
import { useActiveStore } from "@/providers/active-store-provider";
import { useAuth } from "@/providers/auth-provider";

export const FEE_OWNER_ONLY = "Only an owner or admin can change this.";
export const FEE_SAVE_ERROR = "Couldn't save that. Your fee was not changed. Try again in a moment.";
export const FEE_READ_ERROR = "Couldn't read your payment fee. Try again in a moment.";

/** The fee as the field shows it: two decimals, as drawn ("2.00"). */
const feeText = (n: number) => fmtNum(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/**
 * "Where it comes from" for a fee that is set (OF-6, owner approved 2026-12-23). ★Never claims a change the viewer did not make: "Set by you" only when the api says the viewer set it.
 * A fee with no date (set before the api held it) has no line (null). `dateOf` is `useLocale().formatDateOrNull`: the BUSINESS's zone, never the browser's, and null while the zone is not known (the date is then left off).
 */
export function setLine(view: Pick<PaymentFeeView, "paymentFeePct" | "setAt" | "setBy">, dateOf: (iso: string, options: Intl.DateTimeFormatOptions) => string | null): string | null {
  if (view.paymentFeePct === null || !view.setAt) return null;
  const date = dateOf(view.setAt, { day: "numeric", month: "short" });
  const who = view.setBy ? (view.setBy.you ? "Set by you" : view.setBy.name ? `Set by ${view.setBy.name}` : "Set by a teammate") : null;
  const line = [who, date].filter(Boolean).join(" · ");
  return line === "" ? null : line;
}

/** The example under the field: the store's own currency symbol when it is known, else "2 of every 100" (never a guessed symbol). */
export function exampleLine(currency: string | null | undefined): string {
  const two = currency ? formatMoney(2, currency) : "2";
  const hundred = currency ? formatMoney(100, currency) : "100";
  return `For example, 2% if your payment provider takes ${two} of every ${hundred}. From 0 to 10, with up to 2 decimals.`;
}

/** What the field holds while editing: the plain number, no grouping, so a typed value round-trips. */
const editText = (n: number | null) => (n === null ? "" : String(n));

/**
 * Commerce › Pricing, directly under "Tax in your prices" (OF-6, owner approved 2026-12-23): what the payment provider keeps from each order.
 * Free. Owners and admins change it; everyone else reads it. ★Not set is an EMPTY field and "Before payment fees", never 0%.
 * ★A failed read is an error with Try again, never "not set". The element id `payment-fee` is the anchor the Offer results link ("Set your payment fee") targets.
 */
export function PaymentFeeCard() {
  const q = usePaymentFee();
  if (q.data === undefined) {
    if (q.isPending) return <LoadingState shape="form" label="Loading your payment fee…" />;
    const status = (q.error as { status?: number } | null)?.status;
    if (isNoStore(q.error) || status === 404 || status === 501) return null;
    return (
      <section id="payment-fee" data-slot="payment-fee-card" className="mb-4 rounded-lg border bg-card p-4">
        <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive-on-tint">
          <span>{FEE_READ_ERROR}</span>
          <Button size="sm" variant="outline" onClick={() => void q.refetch()}>Try again</Button>
        </div>
      </section>
    );
  }
  return <PaymentFeeBody view={q.data} />;
}

function PaymentFeeBody({ view }: { view: PaymentFeeView }) {
  const { business } = useAuth();
  const store = useActiveStore();
  // one business AND one store per form: a switch of either remounts it, so a half-typed fee never reaches another store
  return <PaymentFeeForm key={`${business?._id ?? "none"}:${store.merchantId ?? "one"}`} view={view} />;
}

function PaymentFeeForm({ view }: { view: PaymentFeeView }) {
  const save = useSetPaymentFee();
  const access = useCommerceAccess();
  const { formatDateOrNull } = useLocale();
  const fieldId = useId();
  const errId = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const [lastTry, setLastTry] = useState<number | null | undefined>(undefined);
  const [saved, setSaved] = useState<string | null>(null);

  const locked = !access.canDecide;
  const set = view.paymentFeePct;
  const shown = draft ?? editText(set);
  const unchanged = draft === null || draft.trim() === editText(set);

  const run = (value: number | null) => {
    setProblem(null);
    setSaveFailed(false);
    setSaved(null);
    setLastTry(value);
    save.mutate(value, {
      onSuccess: () => {
        setDraft(null);
        setSaved(value === null ? "Cleared. Profit says Before payment fees again." : "Saved. Profit on offers and prices takes this fee out from now on.");
      },
      onError: (err) => {
        const words = writeFailureSentence(err, { forbidden: FEE_OWNER_ONLY, fallback: FEE_SAVE_ERROR });
        setProblem(words);
        setSaveFailed(words === FEE_SAVE_ERROR);
      },
    });
  };

  const onSave = () => {
    const parsed = parsePaymentFeeInput(shown);
    if (!parsed.ok) {
      setProblem(parsed.error);
      setSaveFailed(false);
      setSaved(null);
      return;
    }
    run(parsed.value);
  };

  const head = (
    <div className="flex flex-wrap items-baseline gap-2">
      <h2 id="payment-fee-title" className="font-display text-base font-semibold">Payment fee</h2>
      <span className="ml-auto text-micro text-muted-foreground">used for profit on offers and prices</span>
    </div>
  );

  // not the store's own storefront: say why, show no field (a marketplace's fees are Peakhour's own rate card)
  if (!view.applies) {
    return (
      <section id="payment-fee" aria-labelledby="payment-fee-title" data-slot="payment-fee-card" className="mb-4 flex flex-col gap-3 rounded-lg border bg-card p-4">
        {head}
        <p className="border-t pt-3 text-sm text-muted-foreground" data-slot="payment-fee-not-applicable">{view.reason ?? "This store does not have a payment fee of its own to set."}</p>
      </section>
    );
  }

  return (
    <section id="payment-fee" aria-labelledby="payment-fee-title" data-slot="payment-fee-card" className="mb-4 flex flex-col gap-3 rounded-lg border bg-card p-4">
      {head}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
        <div className="min-w-0">
          <p className="text-sm font-medium">What your payment provider keeps from each order</p>
          <p className="text-sm text-muted-foreground">For orders on your own storefront. Fees on marketplaces are set by Peakhour, so you don&apos;t enter them.</p>
        </div>
        <StatusPill tone={set === null ? "med" : "ok"}>{set === null ? "Not set" : "Set"}</StatusPill>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <label htmlFor={fieldId} className="text-sm font-medium">Payment fee</label>
          {locked ? (
            <p id={fieldId} className="text-sm tabular-nums" data-slot="payment-fee-readonly">{set === null ? "Not set" : `${feeText(set)} %`}</p>
          ) : (
            <div className="flex items-center gap-1.5">
              <Input
                id={fieldId}
                inputMode="decimal"
                autoComplete="off"
                className="max-w-32"
                value={shown}
                placeholder="e.g. 2.00"
                aria-invalid={problem !== null && saved === null ? true : undefined}
                aria-describedby={problem ? errId : undefined}
                disabled={save.isPending}
                onChange={(e) => {
                  setDraft(e.target.value);
                  setProblem(null);
                  setSaveFailed(false);
                  setSaved(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !unchanged && !save.isPending) onSave();
                }}
              />
              <span aria-hidden className="text-sm text-muted-foreground">%</span>
            </div>
          )}
          <span className="text-micro text-muted-foreground">{exampleLine(view.storeCurrency)}</span>
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-sm font-medium">Where it comes from</span>
          {set === null ? <p className="text-sm">Not set</p> : setLine(view, formatDateOrNull) !== null && <p className="text-sm" data-slot="payment-fee-set-line">{setLine(view, formatDateOrNull)}</p>}
          <span className="text-micro text-muted-foreground">{set === null ? "Profit on offers and prices says Before payment fees until you set it." : "Clear it and profit says Before payment fees again."}</span>
        </div>
      </div>

      {locked ? (
        <p className="text-sm text-muted-foreground">Everyone sees the fee, or that it is not set. {FEE_OWNER_ONLY}</p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={unchanged || save.isPending} onClick={onSave}>{save.isPending ? "Saving…" : "Save"}</Button>
          {set !== null && (
            <Button variant="ghost" disabled={save.isPending} onClick={() => { setDraft(null); run(null); }}>Clear</Button>
          )}
          <span className="text-micro text-muted-foreground">Free. Profit on offers and prices will take this fee out. Prices on your store do not change.</span>
        </div>
      )}
      {problem && (
        <div id={errId} role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive-on-tint">
          <span>{problem}</span>
          {saveFailed && lastTry !== undefined && <Button size="sm" variant="outline" disabled={save.isPending} onClick={() => run(lastTry)}>Try again</Button>}
        </div>
      )}
      {saved && !problem && <p role="status" className="text-sm text-success-on-tint">{saved}</p>}
    </section>
  );
}
