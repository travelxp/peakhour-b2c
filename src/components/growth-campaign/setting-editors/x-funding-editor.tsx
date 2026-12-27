"use client";

import { useQuery } from "@tanstack/react-query";
import { xAdsApi } from "@/lib/api/x-ads";
import { fundingNotice, fundingOptions } from "@/lib/x-ads-money";
import { ChoiceSelect, SMALL_BTN_CLS, controlName } from "./parts";
import type { EditorProps } from "./types";

const AD_MANAGER_URL = "https://ads.x.com";

/**
 * X's funding source: the payment method that bills the campaign, chosen from the business's own X ad account (`GET /v1/x/ads/funding-instruments`, for the account the
 * business starts in). Only an active method is offered (the api refuses any other); a campaign is billed in the method's currency, so each label names it. Left empty, Peakhour
 * uses the account's one active method and asks when there are several.
 */
export function XFundingEditor({ row, channel, value, onChange, onClear, disabled }: EditorProps<string>) {
  const accounts = useQuery({ queryKey: ["x-ads-accounts"], queryFn: () => xAdsApi.listAccounts(), retry: false, staleTime: 60_000 });
  const accountId = accounts.data?.defaultId ?? accounts.data?.enabledIds?.[0];
  const funding = useQuery({ queryKey: ["x-ads-funding", accountId], enabled: !!accountId, retry: false, staleTime: 60_000, queryFn: () => xAdsApi.listFundingInstruments(accountId!) });
  const notice = accountId ? fundingNotice(funding) : null;
  const options = fundingOptions(funding.data).filter((o) => o.selectable).map((o) => ({ value: o.id, label: o.label }));
  const listed = (funding.data ?? []).some((f) => f.id === value);
  const note = accounts.isError || (accounts.isSuccess && !accountId)
    ? "Choose this business's X ad account in Connected accounts to pick a payment method."
    : notice === "empty" ? "This X ad account has no payment method yet. Add one in X Ads Manager."
    : notice === "none-active" ? "This X ad account has no active payment method. Reactivate or add one in X Ads Manager."
    : notice === "error" ? "Could not load the payment methods just now."
    : value && funding.isSuccess && !listed ? "That payment method is not on this X ad account any more. Pick another."
    : undefined;
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-end gap-2">
        <ChoiceSelect label={controlName(channel, row)} items={options} value={value ?? null} placeholder={funding.isPending && !!accountId ? "Loading payment methods" : "The account's only active method"} disabled={disabled || options.length === 0}
          onChange={(v) => onChange(v)} />
        {onClear && value !== undefined && <button type="button" className={SMALL_BTN_CLS} disabled={disabled} onClick={onClear}>Use the default</button>}
        {notice === "error" && <button type="button" className={SMALL_BTN_CLS} disabled={funding.isFetching} onClick={() => void funding.refetch()}>Try again</button>}
      </div>
      {note && <p role="status" className="text-micro text-muted-foreground">{note}{notice !== "error" && !accounts.isError && accountId ? <> <a className="underline" href={AD_MANAGER_URL} target="_blank" rel="noreferrer noopener">X Ads Manager</a></> : null}</p>}
    </div>
  );
}
