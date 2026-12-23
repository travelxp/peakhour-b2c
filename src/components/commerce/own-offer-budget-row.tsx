"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCommerceAccess } from "@/hooks/use-can-decide-prices";
import { useOwnOfferBudget, useSetOwnOfferBudget } from "@/hooks/use-own-offer-budget";
import { fmtNum } from "@/lib/number-format";

export const OWN_BUDGET_TITLE = "Your own offer budget";
export const OWN_BUDGET_HELP = "Your store has no paid orders in the last 30 days, so Peakhour has no margin to set an offer budget from. Set the most you are happy to give away in discounts.";
export const OWN_BUDGET_HELP_NEUTRAL = "If your store has no paid orders in the last 30 days, Peakhour uses this as your offer budget.";
export const OWN_BUDGET_OWNER_ONLY = "Only an owner or admin can change this.";
export const OWN_BUDGET_BAD_AMOUNT = "Enter an amount of at least 1, or leave it empty to clear it.";
export const OWN_BUDGET_NO_CURRENCY = "Your store's currency isn't known yet, so a budget can't be set.";
export const OWN_BUDGET_NONE_SET = "No budget is set, so offers are refused until you set one.";
export const OWN_BUDGET_SAVE_ERROR = "Couldn't save that. Try again in a moment.";
export const OWN_BUDGET_IN_USE = "Your store has no paid orders in the last 30 days, so this is your offer budget now.";
export const OWN_BUDGET_UNKNOWN = "Couldn't check whether your store needs its own budget. Try again in a moment.";

const MAX_MINOR = 2_147_483_647;

/** The typed major-unit amount to whole minor units; `null` = empty (clear), `"bad"` = not an acceptable amount. `decimals` is the api's. */
export function parseBudgetInput(text: string, decimals: number): number | null | "bad" {
  const t = text.trim();
  if (t === "") return null;
  // a comma is only a thousands separator, in groups of three; "12,50" is refused, never read as 1250
  if (!/^(\d+|\d{1,3}(,\d{3})+)(\.\d+)?$/.test(t)) return "bad";
  const [whole, frac = ""] = t.replace(/,/g, "").split(".");
  if (frac.length > decimals) return "bad";
  const minor = Number(whole) * 10 ** decimals + Number(frac.padEnd(decimals, "0") || "0");
  if (!Number.isSafeInteger(minor) || minor < 10 ** decimals || minor > MAX_MINOR) return "bad";
  return minor;
}

function toInput(minor: number, decimals: number): string {
  return (minor / 10 ** decimals).toFixed(decimals);
}

/** Commerce › Pricing: the merchant's own offer budget, for a store with no paid orders. Owner or admin edits; everyone else reads. */
export function OwnOfferBudgetRow() {
  const q = useOwnOfferBudget();
  const save = useSetOwnOfferBudget();
  const access = useCommerceAccess();
  const view = q.data;
  const saved = view?.ownOfferBudget ?? null;
  const code = view?.storeCurrency ?? null;
  const decimals = view?.storeDecimals ?? null;
  // a saved budget in another currency is not shown as the store's: the field starts empty
  const fieldFor = (v: typeof view) => {
    const b = v?.ownOfferBudget;
    return b && v?.storeCurrency === b.currency && v.storeDecimals !== null ? toInput(b.amountMinor, v.storeDecimals) : "";
  };
  const [text, setText] = useState(() => fieldFor(view));
  const [bad, setBad] = useState(false);
  // reset the field only when the SAVED budget changes (a refetch of the same answer must not wipe what is being typed);
  // adjusting state during render, not in an effect
  const savedKey = view ? `${saved?.amountMinor ?? ""}|${saved?.currency ?? ""}|${code ?? ""}` : null;
  const [seenKey, setSeenKey] = useState(savedKey);
  if (seenKey !== savedKey) {
    setSeenKey(savedKey);
    setText(fieldFor(view));
    setBad(false);
  }

  // nothing to show until the api answers; a failed or missing read must not break the card around it
  // ★Asked only when the api says this store needs one (`inUse`: no paid orders in 30 days). With sales the api sets the budget from margin and nothing is asked (owner feedback 2026-12-23).
  if (!view || view.inUse === false) return null;
  const locked = !access.canDecide;
  const unknownCurrency = code === null || decimals === null;
  const status = (save.error as { status?: number } | null)?.status;
  const errCode = (save.error as { code?: string } | null)?.code;
  const mismatch = saved !== null && saved.currency !== code;

  const onSave = () => {
    if (code === null || decimals === null) return;
    const parsed = parseBudgetInput(text, decimals);
    if (parsed === "bad") { setBad(true); return; }
    setBad(false);
    save.mutate(parsed);
  };
  const savedLine = saved && code !== null && decimals !== null && !mismatch
    ? `Set to ${saved.currency} ${fmtNum((saved.amountMinor / 10 ** decimals), { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}.`
    : null;

  return (
    <div data-slot="own-offer-budget" className="flex flex-col gap-2 border-t pt-3">
      <h3 id="own-offer-budget-title" className="text-sm font-medium">{OWN_BUDGET_TITLE}</h3>
      <p className="text-sm text-muted-foreground">{view.inUse === true ? (view.helpLine || OWN_BUDGET_HELP) : OWN_BUDGET_HELP_NEUTRAL}</p>
      {unknownCurrency && <p className="text-sm text-muted-foreground">{OWN_BUDGET_NO_CURRENCY}</p>}
      {!unknownCurrency && mismatch && (
        <p className="text-sm text-muted-foreground">{`Your own offer budget is in ${saved!.currency}, but your store sells in ${code}. Set it again in ${code}.`}</p>
      )}
      {savedLine && <p className="text-sm tabular-nums">{savedLine}</p>}
      {view.inUse === true && saved && !mismatch && <p className="text-sm text-muted-foreground">{OWN_BUDGET_IN_USE}</p>}
      {view.inUse === true && (!saved || mismatch) && <p className="text-sm text-muted-foreground">{OWN_BUDGET_NONE_SET}</p>}
      {view.inUse === null && <p className="text-sm text-muted-foreground">{OWN_BUDGET_UNKNOWN}</p>}
      {locked ? (
        <p className="text-sm text-muted-foreground">{OWN_BUDGET_OWNER_ONLY}</p>
      ) : !unknownCurrency && (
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
            onChange={(e) => { setText(e.target.value); setBad(false); if (save.isError) save.reset(); }}
          />
          <Button type="button" size="sm" disabled={save.isPending} onClick={onSave}>Save</Button>
        </div>
      )}
      {bad && <p role="alert" className="text-sm text-destructive-on-tint">{OWN_BUDGET_BAD_AMOUNT}</p>}
      {save.isError && (
        <p role="alert" className="text-sm text-destructive-on-tint">
          {errCode === "BAD_AMOUNT" ? OWN_BUDGET_BAD_AMOUNT
            : errCode === "BAD_REQUEST" ? OWN_BUDGET_NO_CURRENCY
            : status === 403 ? OWN_BUDGET_OWNER_ONLY : OWN_BUDGET_SAVE_ERROR}
        </p>
      )}
    </div>
  );
}
