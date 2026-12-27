"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { isNoStore } from "@/components/commerce/commerce-states";
import { useCommerceAccess } from "@/hooks/use-can-decide-prices";
import { useLocale } from "@/hooks/use-locale";
import { useSetTaxRate, useTaxRate, type TaxRateView } from "@/hooks/use-tax-rate";
import { parseTaxRateInput, writeFailureSentence } from "@/lib/commerce-settings-words";
import { useActiveStore } from "@/providers/active-store-provider";
import { useAuth } from "@/providers/auth-provider";

export const TAX_OWNER_ONLY = "Only an owner or admin can change the tax rate. Everyone else sees the rate and where it comes from.";
export const TAX_SAVE_ERROR = "Couldn't save that. Try again in a moment.";

/**
 * The one line under the title: whether the store's prices include tax, in the api's own terms (channel-economics `taxOf`):
 * tax-inclusive with a usable rate takes the tax out; tax-inclusive with NO usable rate makes every margin gate refuse (price tests and offers wait);
 * tax-exclusive or not yet known takes nothing out. `taxInclusive` is the store's own setting, read from the store, not learned from orders.
 */
export function inclusiveLine(view: Pick<TaxRateView, "taxInclusive" | "taxRatePct">): { title: string; text: string; pill: string; tone: "ok" | "med" | "high" } {
  if (view.taxInclusive === true) {
    if (view.taxRatePct === null) {
      return { title: "Your shop prices include tax", text: "There is no tax rate yet, so price tests and offers wait until there is one. Set it here, or it is learned from your orders.", pill: "Rate needed", tone: "high" };
    }
    return { title: "Your shop prices include tax", text: "Peakhour takes the tax out before it works out a margin.", pill: "Includes tax", tone: "ok" };
  }
  if (view.taxInclusive === false) {
    return { title: "Your shop prices don't include tax", text: "Nothing is taken out before a margin is worked out.", pill: "Tax not included", tone: "med" };
  }
  return { title: "Not known yet whether prices include tax", text: "Peakhour reads this from your store. Until then, margins are worked out as if tax is not included.", pill: "Not known yet", tone: "med" };
}

/** What the card says after Clear, from the view the api returned (never assumes an orders rate exists). */
export function clearedLine(view: Pick<TaxRateView, "taxInclusive" | "taxRatePct">, pct: (n: number) => string): string {
  if (view.taxRatePct !== null) return `Cleared. Margins use the rate from your orders (${pct(view.taxRatePct)}) again.`;
  return view.taxInclusive === true ? "Cleared. There is no rate now, so price tests and offers wait until there is one." : "Cleared. There is no rate now.";
}

/** Where the rate in use comes from, in words. */
export function sourceLine(view: Pick<TaxRateView, "source" | "learnedPct">): string {
  if (view.source === "merchant") return "Set by you";
  if (view.source === "orders") return "Learned from your orders";
  return view.learnedPct === null ? "No rate yet" : "Not set";
}

/** Commerce › Pricing: the tax percentage inside the store's prices. Free; changes the margins checked from now on, never a price on the store. */
export function TaxCard() {
  const q = useTaxRate();
  if (q.data === undefined) {
    if (q.isPending) return <LoadingState shape="form" label="Loading the tax rate" />;
    const status = (q.error as { status?: number } | null)?.status;
    if (isNoStore(q.error) || status === 404 || status === 501) return null;
    // a failed read is never shown as "no rate": nobody knows what the rate is
    return <ErrorState what="the tax rate" reason="Nothing was changed." onRetry={() => void q.refetch()} />;
  }
  return <TaxCardBody view={q.data} />;
}

function TaxCardBody({ view }: { view: TaxRateView }) {
  const { business } = useAuth();
  const store = useActiveStore();
  // The form's own state belongs to one business AND one store: a switch of either remounts it, so a half-typed rate never reaches another store.
  return <TaxForm key={`${business?._id ?? "none"}:${store.merchantId ?? "one"}`} view={view} />;
}

function TaxForm({ view }: { view: TaxRateView }) {
  const save = useSetTaxRate();
  const access = useCommerceAccess();
  const { formatNumber } = useLocale();
  const fieldId = useId();
  const errId = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const pct = (n: number) => `${formatNumber(n, { maximumFractionDigits: 2 })}%`;
  const locked = !access.canDecide;
  const head = inclusiveLine(view);
  const shown = draft ?? (view.setPct === null ? "" : String(view.setPct));
  const unchanged = draft === null || draft.trim() === (view.setPct === null ? "" : String(view.setPct));
  const differs = view.setPct !== null && view.learnedPct !== null && view.setPct !== view.learnedPct;

  const run = (value: number | null) => {
    setProblem(null);
    setSaved(null);
    save.mutate(value, {
      onSuccess: (next) => {
        setDraft(null);
        setSaved(value === null ? clearedLine(next, pct) : "Saved. Margins use this rate from now on.");
      },
      onError: (err) => setProblem(writeFailureSentence(err, { forbidden: TAX_OWNER_ONLY, fallback: TAX_SAVE_ERROR })),
    });
  };

  const onSave = () => {
    const parsed = parseTaxRateInput(shown);
    if (!parsed.ok) {
      setProblem(parsed.error);
      setSaved(null);
      return;
    }
    run(parsed.value);
  };

  return (
    <section aria-labelledby="tax-card-title" data-slot="tax-card" className="mb-4 flex flex-col gap-3 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 id="tax-card-title" className="font-display text-base font-semibold">Tax in your prices</h2>
        <span className="ml-auto text-micro text-muted-foreground">used for every margin, price test and offer</span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
        <div className="min-w-0">
          <p className="text-sm font-medium">{head.title}</p>
          <p className="text-sm text-muted-foreground">{head.text}</p>
        </div>
        <StatusPill tone={head.tone}>{head.pill}</StatusPill>
      </div>

      {view.source === null && view.setPct === null && (
        <p className="text-sm text-muted-foreground">No rate yet. Peakhour learns the rate from your orders once a few have tax on them, or you can set it here.</p>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <label htmlFor={fieldId} className="text-sm font-medium">Tax rate</label>
          {locked ? (
            <p className="text-sm tabular-nums" data-slot="tax-rate-readonly">{view.taxRatePct === null ? "Not set" : pct(view.taxRatePct)}</p>
          ) : (
            <div className="flex items-center gap-1.5">
              <Input
                id={fieldId}
                inputMode="decimal"
                autoComplete="off"
                className="max-w-32"
                value={shown}
                placeholder={view.learnedPct === null ? "For example 18" : String(view.learnedPct)}
                aria-invalid={problem !== null && saved === null ? true : undefined}
                aria-describedby={problem ? errId : undefined}
                disabled={save.isPending}
                onChange={(e) => {
                  setDraft(e.target.value);
                  setProblem(null);
                  setSaved(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !unchanged && !save.isPending) onSave();
                }}
              />
              <span aria-hidden className="text-sm text-muted-foreground">%</span>
            </div>
          )}
          <span className="text-micro text-muted-foreground">
            {view.learnedPct === null
              ? "Your rate is used when there is one."
              : differs
                ? `Your orders show ${pct(view.learnedPct)}. Your rate is used when the two differ.`
                : `Your orders show ${pct(view.learnedPct)}.`}
          </span>
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-sm font-medium">Where it comes from</span>
          <p className="text-sm">{sourceLine(view)}{view.source !== null && view.taxRatePct !== null ? ` · ${pct(view.taxRatePct)} in use` : ""}</p>
          <span className="text-micro text-muted-foreground">{view.setPct !== null ? (view.learnedPct !== null ? "Clear your rate to use the rate from your orders again." : "Clear your rate to have no rate.") : "Set a rate to use your own instead."}</span>
        </div>
      </div>

      {locked ? (
        <p className="text-sm text-muted-foreground">{TAX_OWNER_ONLY}</p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={unchanged || save.isPending} onClick={onSave}>{save.isPending ? "Saving…" : "Save"}</Button>
          {view.setPct !== null && (
            <Button variant="ghost" disabled={save.isPending} onClick={() => { setDraft(null); run(null); }}>Clear my rate</Button>
          )}
          <span className="text-micro text-muted-foreground">Free. Changes the margins Peakhour checks from now on; prices on your store do not change.</span>
        </div>
      )}
      {problem && <p id={errId} role="alert" className="text-sm text-destructive-on-tint">{problem}</p>}
      {saved && !problem && <p role="status" className="text-sm text-success-on-tint">{saved}</p>}
    </section>
  );
}
