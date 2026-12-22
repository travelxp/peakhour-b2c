"use client";

import { AlertTriangle, FileClock, Undo2, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import { StatusPill, type StatusTone } from "@/components/console/status-pill";
import { useLocale } from "@/hooks/use-locale";
import { agentLabel } from "@/lib/commerce-agents";
import { minorToMajor } from "@/lib/money";
import { canRevert, failureLine, revertLabel, statusMeta } from "@/lib/commerce-action-status";
import { useCommerceActions, useApproveAction, useExecuteAction, useRevertAction, type ActionableItem } from "@/hooks/use-commerce-actions";
import { DECIDER_REASON, ROLE_NOTICE, SAFETY_REASON } from "@/lib/commerce-decide";
import { useCommerceAccess } from "@/hooks/use-can-decide-prices";

/**
 * "Ready to ship": the actions a merchant can act on, routed by ledger status (the ship loop of the WordPress plugin).
 *   proposed -> Approve; approved -> Ship it (or Stage, when the capability only stages; the row says which BEFORE the click);
 *   executed / staged -> Revert; outcome_unknown (a write that may have applied) -> "Undo to be sure".
 * An `executing` markdown is never listed, so it never shows an undo. Approve and Ship need a decider (owner or admin); Revert needs an
 * editor or above. The toasts come from the hooks (commerce-action-status). Only the row in flight is disabled.
 */
const TONE: Record<string, StatusTone> = { warning: "high", secondary: "ok", outline: "med" };

export function PendingExecutions() {
  const { data, isLoading, isError, refetch } = useCommerceActions();
  const approve = useApproveAction();
  const execute = useExecuteAction();
  const revert = useRevertAction();
  const { canDecide, canAct } = useCommerceAccess();

  const items = data?.items ?? [];
  // One mutation in flight disables only its own row, and only the buttons of that mutation: another row stays usable.
  const inFlight = (m: { isPending: boolean; variables: string | undefined }, id: string) => m.isPending && m.variables === id;

  return (
    <section data-slot="ready-to-ship" className="flex flex-col gap-2.5 rounded-lg border bg-card px-4 py-3.5">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="font-display text-[0.9375rem] font-semibold">Ready to ship</h2>
        {items.length > 0 && <span className="ml-auto text-sm tabular-nums text-muted-foreground">{items.length}</span>}
      </div>
      {isLoading ? (
        <LoadingState shape="list" label="Loading what is ready to ship" className="[&>div]:border-0 [&>div]:p-0" />
      ) : isError ? (
        <ErrorState what="what is ready to ship" reason="This is a problem reading it, not an empty list." onRetry={() => void refetch()} />
      ) : items.length === 0 ? (
        <p className="py-2 text-sm text-muted-foreground">Nothing waiting to ship. Approved actions and agent proposals show up here for you to ship or undo.</p>
      ) : (
        <ul className="flex flex-col">
          {items.map((item) => (
            <ActionRow
              key={item.id}
              item={item}
              busy={{ approve: inFlight(approve, item.id), execute: inFlight(execute, item.id), revert: inFlight(revert, item.id) }}
              canDecide={canDecide}
              canAct={canAct}
              onApprove={() => approve.mutate(item.id)}
              onExecute={() => execute.mutate(item.id)}
              onRevert={() => revert.mutate(item.id)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

export function ActionRow({ item, busy, canDecide, canAct, onApprove, onExecute, onRevert }: {
  item: ActionableItem;
  busy: { approve: boolean; execute: boolean; revert: boolean };
  canDecide: boolean;
  canAct: boolean;
  onApprove: () => void;
  onExecute: () => void;
  onRevert: () => void;
}) {
  const { formatNumber } = useLocale();
  const p = item.prediction;
  const projected = p && typeof p.valueMinor === "number" && p.currency
    ? formatNumber(minorToMajor(p.valueMinor, p.currency), { style: "currency", currency: p.currency, maximumFractionDigits: 0 })
    : null;
  const willStage = item.status === "approved" && item.capability?.mode !== "execute";
  const meta = statusMeta(item.status);
  const failure = failureLine(item.status, item.failure);
  const needsDecider = item.status === "proposed" || item.status === "approved";

  return (
    <li className="flex flex-col gap-1.5 border-t py-2.5 text-sm first:border-t-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-semibold">{item.title}</p>
          <div className="flex flex-wrap items-center gap-x-2 text-micro text-muted-foreground">
            <span>{agentLabel(item.agent)}</span>
            {projected && <span className="font-medium text-success-on-tint">{projected}</span>}
          </div>
        </div>
        <StatusPill tone={TONE[meta.tone] ?? "med"}>{meta.label}</StatusPill>
      </div>
      {failure && (
        <p className="flex items-start gap-1 text-micro text-warning-on-tint">
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-3 shrink-0" />
          {failure}
        </p>
      )}
      {willStage && item.capability && (
        <p className="flex items-start gap-1 text-micro text-warning-on-tint">
          <FileClock aria-hidden="true" className="mt-0.5 size-3 shrink-0" />
          {item.capability.reason}
        </p>
      )}
      {needsDecider && !canDecide ? <p data-slot="role-notice" className="text-micro text-muted-foreground">{ROLE_NOTICE}</p> : canRevert(item.status) && !canAct ? <p data-slot="role-notice" className="text-micro text-muted-foreground">{SAFETY_REASON}</p> : null}
      <div className="flex flex-wrap gap-2">
        {item.status === "proposed" && (
          <Button size="sm" disabled={busy.approve || !canDecide} title={canDecide ? undefined : DECIDER_REASON} onClick={onApprove}>Approve</Button>
        )}
        {item.status === "approved" && (
          <Button size="sm" disabled={busy.execute || !canDecide} title={canDecide ? undefined : DECIDER_REASON} onClick={onExecute}>
            {willStage ? (<><FileClock aria-hidden="true" className="size-3.5" /> Stage</>) : (<><Zap aria-hidden="true" className="size-3.5" /> Ship it</>)}
          </Button>
        )}
        {canRevert(item.status) && (
          <Button size="sm" variant="ghost" disabled={busy.revert || !canAct} title={canAct ? undefined : SAFETY_REASON} onClick={onRevert}>
            <Undo2 aria-hidden="true" className="size-3.5" /> {revertLabel(item.status)}
          </Button>
        )}
      </div>
    </li>
  );
}
