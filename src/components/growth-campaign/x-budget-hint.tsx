"use client";

import { useQuery } from "@tanstack/react-query";
import { channelBudget, planDays, type CampaignPlan } from "@/lib/api/campaign-plan";
import { xAdsApi } from "@/lib/api/x-ads";
import { formatMoneyOrNumber } from "@/lib/outcome-value";
import { normalizeCurrency, planBudgetHint } from "@/lib/x-ads-money";

/** Under the plan's X budget row: when the payment method bills in another currency than the plan, both amounts a day (the old create dialog's "about" line). Says nothing when they match or are unknown. */
export function XBudgetHint({ plan }: { plan: CampaignPlan }) {
  const accounts = useQuery({ queryKey: ["x-ads-accounts"], queryFn: () => xAdsApi.listAccounts(), retry: false, staleTime: 60_000 });
  const accountId = accounts.data?.defaultId ?? accounts.data?.enabledIds?.[0];
  const funding = useQuery({ queryKey: ["x-ads-funding", accountId], enabled: !!accountId, retry: false, staleTime: 60_000, queryFn: () => xAdsApi.listFundingInstruments(accountId!) });
  const chosen = (plan.channelSettings?.x as Record<string, unknown> | undefined)?.funding as string | undefined;
  const active = (funding.data ?? []).filter((f) => f.status?.trim().toUpperCase() === "ACTIVE");
  const method = chosen ? active.find((f) => f.id === chosen) : active.length === 1 ? active[0] : undefined;
  const fundingCurrency = normalizeCurrency(method?.currency);
  const planCurrency = normalizeCurrency(plan.currency);
  const differs = !!fundingCurrency && !!planCurrency && fundingCurrency !== planCurrency;
  const unit = useQuery({ queryKey: ["x-ads-unit-in-plan", fundingCurrency], enabled: differs, retry: false, staleTime: 5 * 60_000, queryFn: () => xAdsApi.budgetInPlanCurrency(1, fundingCurrency!) });
  const days = plan.startDate && plan.endDate ? Math.max(1, planDays(plan.startDate, plan.endDate)) : 0;
  const daily = days ? channelBudget(plan, "x") / days : 0;
  const text = days ? planBudgetHint(daily, planCurrency, fundingCurrency, unit.data?.planAmount, formatMoneyOrNumber) : null;
  return text ? <span data-slot="x-budget-hint" role="status" className="block text-micro text-muted-foreground">{text}</span> : null;
}
