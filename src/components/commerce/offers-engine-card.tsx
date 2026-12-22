"use client";

import { useState } from "react";
import { Switch } from "@/components/ui/switch";
import { ConfirmAction } from "@/components/console/confirm-action";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import { isNoStore } from "@/components/commerce/commerce-states";
import { quotePrice } from "@/lib/peaks-price-label";
import { OwnOfferBudgetRow } from "@/components/commerce/own-offer-budget-row";
import { useAuth } from "@/providers/auth-provider";
import { useActiveStore } from "@/providers/active-store-provider";
import { useCommerceAccess } from "@/hooks/use-can-decide-prices";
import { useOffersEngine, useSetOffersEngine, type OffersEngineTask } from "@/hooks/use-offers-engine";

export const ON_LINE = "Peakhour writes offer and campaign ideas for you and charges Peaks for each.";
export const OWNER_ONLY_LINE = "Only an owner or admin can switch this on or off.";
export const OFF_CONFIRM_LINE = "Offers that are already live keep running until they end. Waiting offers can still be approved or undone.";
export const OFF_LINE_FALLBACK = "Peakhour isn't writing new offer or campaign ideas.";
export const SAVE_ERROR = "Couldn't save that. Try again in a moment.";

/** One Peaks line. `null` is "no price row": say so, never "free". */
export function peaksText(peaks: number | null): string {
  if (peaks === null) return "price not set";
  const q = quotePrice({ free: peaks === 0, peaks });
  // the shared label is the bare figure (or "Free"): the unit is the caller's
  return q.free ? q.label : `${q.label} ${peaks === 1 ? "Peak" : "Peaks"}`;
}

function TaskLine({ t }: { t: OffersEngineTask }) {
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
      <span><span className="font-medium">{t.label}</span> <span className="text-muted-foreground">{t.when}</span></span>
      <span className="tabular-nums">{peaksText(t.peaks)}</span>
    </li>
  );
}

/** Commerce › Pricing: the Offers Engine on/off switch, with the Peaks line per task. */
export function OffersEngineCard() {
  const q = useOffersEngine();
  const save = useSetOffersEngine();
  const access = useCommerceAccess();
  const { org } = useAuth();
  const store = useActiveStore();
  const [confirmOff, setConfirmOff] = useState(false);

  if (q.data === undefined) {
    if (q.isPending) return <LoadingState shape="form" label="Loading the Offers Engine" />;
    const status = (q.error as { status?: number } | null)?.status;
    if (isNoStore(q.error) || status === 404 || status === 501) return null;
    // a failed read is never shown as a switch: nobody knows whether it is on or off
    return <ErrorState what="the Offers Engine" reason="Nothing was changed." onRetry={() => void q.refetch()} />;
  }

  const view = q.data;
  const on = view.offersEngine === "on";
  const locked = !access.canDecide;

  return (
    <section aria-labelledby="offers-engine-title" data-slot="offers-engine-card" className="mb-4 flex flex-col gap-3 rounded-lg border bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="offers-engine-title" className="font-display text-base font-semibold">Offers Engine</h2>
          <p className="text-sm text-muted-foreground">{on ? ON_LINE : view.offLine ? `${OFF_LINE_FALLBACK} ${view.offLine}` : OFF_LINE_FALLBACK}</p>
        </div>
        <Switch
          aria-labelledby="offers-engine-title"
          checked={on}
          disabled={locked || save.isPending}
          onCheckedChange={(next) => (next ? save.mutate("on") : setConfirmOff(true))}
        />
      </div>
      {locked && <p className="text-sm text-muted-foreground">{OWNER_ONLY_LINE}</p>}
      {save.isPending && <p role="status" className="text-sm text-muted-foreground">Saving</p>}
      {save.isError && <p role="alert" className="text-sm text-destructive-on-tint">{(save.error as { status?: number } | null)?.status === 403 ? OWNER_ONLY_LINE : SAVE_ERROR}</p>}
      <ul className="flex flex-col gap-1.5 border-t pt-3">
        {view.tasks.map((t) => <TaskLine key={`${t.label}|${t.when}`} t={t} />)}
      </ul>
      {/* keyed by org and store: a switch remounts it, so typed text and a stale save error never carry to another store */}
      <OwnOfferBudgetRow key={`${org?._id ?? ""}:${store.merchantId ?? ""}`} />
      <ConfirmAction
        inline
        open={confirmOff}
        onOpenChange={setConfirmOff}
        title="Switch the Offers Engine off?"
        what="Peakhour stops writing new offer and campaign ideas, so nothing new is charged."
        stops={OFF_CONFIRM_LINE}
        confirmLabel="Switch off"
        destructive
        pending={save.isPending}
        onConfirm={() => save.mutate("off")}
      />
    </section>
  );
}
