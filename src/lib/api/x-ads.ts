import { api } from "@/lib/api";

export interface XAdAccount {
  id: string;
  name: string;
  // No currency: X's account object has none (checked live 2026-10-22).
  // An account's currency comes from its funding instruments.
  timezone: string;
  approvalStatus: string;
}

export interface XFundingInstrument {
  id: string;
  type: string;
  currency: string;
  description: string;
  status: string;
}

export interface XCampaign {
  id: string;
  name: string;
  status: string;
  dailyBudgetAmountLocalMicro: number;
  totalBudgetAmountLocalMicro?: number;
  startTime?: string;
  endTime?: string;
  fundingInstrumentId: string;
  /** Peakhour has this campaign on record for this business. `false`: made outside Peakhour (X Ads Manager), so it cannot be changed here. Absent from an older api: taken as on record. */
  onRecord?: boolean;
  /** Another Peakhour business holds it (a shared ad account): not "made outside Peakhour", and not listed as such. Only a flag; nothing of that business is sent. */
  heldByAnotherBusiness?: boolean;
}

export interface XLineItem { id: string; name: string; campaignId: string; status: string; objective: string }
export interface XPromotedTweet { id: string; lineItemId: string; tweetId: string; status: string; approvalStatus: string }

export interface XCampaignAnalytics {
  id: string;
  impressions: number;
  engagements: number;
  clicks: number;
  spend: number;
  retweets: number;
  likes: number;
  replies: number;
}

export interface CreateCampaignInput {
  accountId: string;
  name: string;
  fundingInstrumentId: string;
  dailyBudgetAmountLocalMicro: number;
  totalBudgetAmountLocalMicro?: number;
  status?: "ACTIVE" | "PAUSED";
  startTime?: string;
  endTime?: string;
}

export const xAdsApi = {
  listAccounts: () => api.get<XAdAccountsResponse>("/v1/x/ads/ad-accounts"),

  budgetInPlanCurrency: (amount: number, currency: string) =>
    api.get<XBudgetInPlanCurrency>("/v1/x/ads/budget-in-plan-currency", { amount: String(amount), currency }),

  listFundingInstruments: (accountId: string) =>
    api.get<XFundingInstrument[]>("/v1/x/ads/funding-instruments", { accountId }),

  listCampaigns: (accountId: string) =>
    api.get<XCampaign[]>("/v1/x/ads/campaigns", { accountId }),

  /** The ad groups (line items) of one campaign. */
  listLineItems: (accountId: string, campaignId: string) =>
    api.get<XLineItem[]>("/v1/x/ads/line-items", { accountId, campaignId }),

  /** The promoted posts (X's ads) of one ad group. */
  listPromotedTweets: (accountId: string, lineItemId: string) =>
    api.get<XPromotedTweet[]>("/v1/x/ads/promoted-tweets", { accountId, lineItemId }),

  createCampaign: (input: CreateCampaignInput) =>
    api.post<XCampaign>("/v1/x/ads/campaigns", input),

  // accountId IS sent: an X user can have several ad accounts, and the api
  // used to fall back to whichever one was stored at connect time — so pausing
  // or activating a campaign could hit an account the operator wasn't looking
  // at. The api validates it; absent, it uses the campaign's own account, else the business's default (MR-G3).
  setCampaignStatus: (
    accountId: string,
    campaignId: string,
    status: "ACTIVE" | "PAUSED"
  ) =>
    api.patch<unknown>(`/v1/x/ads/campaigns/${campaignId}/status`, {
      accountId,
      status,
    }),

  analytics: (params: {
    accountId: string;
    campaignIds: string[];
    startDate: string;
    endDate: string;
  }) =>
    api.get<XCampaignAnalytics[]>("/v1/x/ads/analytics", {
      accountId: params.accountId,
      campaignIds: params.campaignIds.join(","),
      startDate: params.startDate,
      endDate: params.endDate,
    }),
};

const MICROS = 1_000_000;

export function dollarsToMicros(dollars: number): number {
  return Math.round(dollars * MICROS);
}

export function microsToDollars(micros: number): number {
  return micros / MICROS;
}

/** A budget in X's currency, in the plan's (the api's `convertMoney` over its exchange rates). `planAmount` is null when there is nothing to show. */
export interface XBudgetInPlanCurrency {
  planCurrency: string | null;
  planAmount: number | null;
}

/** `GET /v1/x/ads/ad-accounts`: the login's ad accounts with the business's own choice, resolved by the api (`businessAdAccounts`). */
export interface XAdAccountsResponse {
  accounts: XAdAccount[];
  /** The accounts this business may run new spend in. */
  enabledIds: string[];
  /** The default among them; absent when several are enabled and none is the default. */
  defaultId?: string;
}
