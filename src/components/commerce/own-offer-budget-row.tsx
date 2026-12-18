"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCommerceAccess } from "@/hooks/use-can-decide-prices";
import { useOwnOfferBudget, useSetOwnOfferBudget } from "@/hooks/use-own-offer-budget";
import { formatMoneyCode } from "@/lib/outcome-value";

export const OWN_BUDGET_TITLE = "Your own offer budget";
export const OWN_BUDGET_HELP = "Used only while your store has no paid orders in the last 30 days. Once orders come in, Peakhour sets the budget from your margin again.";
export const OWN_BUDGET_OWNER_ONLY = "Only an owner or admin can change this.";
export const OWN_BUDGET_BAD_AMOUNT = "Enter a whole amount of at least 1, or leave it empty to clear it.";
export const OWN_BUDGET_SAVE_ERROR = "Couldn't save that. Try again in a moment.";
export const OWN_BUDGET_IN_USE = "Your store has no paid orders in the last 30 days, so this is your offer budget now.";
export const OWN_BUDGET_NOT_IN_USE = "Your store has paid orders, so Peakhour is using your margin. This is kept for when orders stop.";

const MAX_MINOR = 2_147_483_647;

/** Decimals a currency uses (2 for GBP, 0 for JPY); 2 when Intl does not know the code. */
export function currencyDecimals(currency: string): number {
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    return 2;
  }
}

/** The typed major-unit amount to whole minor units; `null` = empty (clear), `"bad"` = not an acceptable amount. */
export function parseBudgetInput(text: string, currency: string): number | null | "bad" {
  const t = text.trim().replace(/,/g, "");
  if (t === "") return null;
  if (!/^\d+(\.\d+)?$/.test(t)) return "bad";
  const d = currencyDecimals(currency);
  const [whole, frac = ""] = t.split(".");
  if (frac.length > d) return "bad";
  const minor = Number(whole) * 10 ** d + Number(frac.padEnd(d, "0") || "0");
  if (!Number.isSafeInteger(minor) || minor < 10 ** d || minor > MAX_MINOR) return "bad";
  return minor;
}

function toInput(minor: number, currency: string): string {
  const d = currencyDecimals(currency);
  return (minor / 10 ** d).toFixed(d);
}

/** Commerce › Pricing: the merchant's own offer budget, for a store with no paid orders. Owner or admin edits; everyone else reads. */
export function OwnOfferBudgetRow() {
  const q = useOwnOfferBudget();
  const save = useSetOwnOfferBudget();
  const access = useCommerceAccess();
  const view = q.data;
  const saved = view?.ownOfferBudget ?? null;
  const [text, setText] = useState(() => (saved ? toInput(saved.amountMinor, saved.currency) : ""));
  const [bad, setBad] = useState(false);
  // reset the field whenever the api's answer changes (adjusting state during render, not in an effect)
  const [seen, setSeen] = useState(view);
  if (seen !== view) {
    setSeen(view);
    setText(view?.ownOfferBudget ? toInput(view.ownOfferBudget.amountMinor, view.ownOfferBudget.currency) : "");
    setBad(false);
  }

  // nothing to show until the api answers; a failed or missing read must not break the card around it
  if (!view) return null;
  const locked = !access.canDecide;
  const code = view.storeCurrency;
  const status = (save.error as { status?: number; code?: string } | null)?.status;
  const errCode = (save.error as { code?: string } | null)?.code;
  const mismatch = saved !== null && saved.currency !== code;

  const onSave = () => {
    const parsed = parseBudgetInput(text, code);
    if (parsed === "bad") { setBad(true); return; }
    setBad(false);
    save.mutate(parsed);
  };

  return (
    <div data-slot="own-offer-budget" className="flex flex-col gap-2 border-t pt-3">
      <h3 id="own-offer-budget-title" className="text-sm font-medium">{OWN_BUDGET_TITLE}</h3>
      <p className="text-sm text-muted-foreground">{OWN_BUDGET_HELP}</p>
      {mismatch && (
        <p className="text-sm text-muted-foreground">{`Your own offer budget is in ${saved!.currency}, but your store sells in ${code}. Set it again in ${code}.`}</p>
      )}
      {saved && !mismatch && <p className="text-sm tabular-nums">{`Set to ${formatMoneyCode(saved.amountMinor / 10 ** currencyDecimals(code), code)}.`}</p>}
      {view.inUse === true && <p className="text-sm text-muted-foreground">{OWN_BUDGET_IN_USE}</p>}
      {view.inUse === false && saved && <p className="text-sm text-muted-foreground">{OWN_BUDGET_NOT_IN_USE}</p>}
      {locked ? (
        <p className="text-sm text-muted-foreground">{OWN_BUDGET_OWNER_ONLY}</p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="own-offer-budget-input" className="text-sm text-muted-foreground">{code}</label>
          <Input
            id="own-offer-budget-input"
            inputMode="decimal"
            className="w-40"
            value={text}
            placeholder="Not set"
            aria-labelledby="own-offer-budget-title"
            aria-invalid={bad || undefined}
            disabled={save.isPending}
            onChange={(e) => { setText(e.target.value); setBad(false); }}
          />
          <Button type="button" size="sm" disabled={save.isPending} onClick={onSave}>Save</Button>
        </div>
      )}
      {bad && <p role="alert" className="text-sm text-destructive-on-tint">{OWN_BUDGET_BAD_AMOUNT}</p>}
      {save.isError && (
        <p role="alert" className="text-sm text-destructive-on-tint">
          {errCode === "BAD_AMOUNT" ? OWN_BUDGET_BAD_AMOUNT : status === 403 ? OWN_BUDGET_OWNER_ONLY : OWN_BUDGET_SAVE_ERROR}
        </p>
      )}
    </div>
  );
}
