import type { CampaignRow } from "@/lib/growth-console";
import type { XAdAccount, XCampaign, XFundingInstrument } from "@/lib/api/x-ads";
import { campaignCurrency, deriveAccountCurrency, normalizeCurrency } from "@/lib/x-ads-money";

/** One account's reads, as the table's hook takes them: its campaigns (each says whether Peakhour has it on record) and its funding methods (null when they could not be read). */
export interface XAccountRead {
  account: Pick<XAdAccount, "id" | "name">;
  campaigns: readonly XCampaign[];
  funding: readonly XFundingInstrument[] | null;
}

/**
 * The X campaigns Peakhour has no record of (made in X Ads Manager), as Campaigns table rows: read-only, named with their ad account. A campaign on record is left out here: it is
 * already a row from Peakhour's own list. Spend and results are not Peakhour's to report for a campaign it does not manage (the api's analytics leave them out), so they say so.
 * The daily budget is X's own figure in the currency of the campaign's funding method; with no readable currency it is absent, never a bare number.
 */
export function outsideCampaignRows(reads: readonly XAccountRead[]): CampaignRow[] {
  const rows: CampaignRow[] = [];
  for (const { account, campaigns, funding } of reads) {
    const accountCurrency = funding ? deriveAccountCurrency(funding) : null;
    for (const c of campaigns) {
      // On record here: already a row. Held by another Peakhour business: not ours, and not "outside Peakhour" either.
      if (c.onRecord !== false || c.heldByAnotherBusiness) continue;
      const currency = funding ? normalizeCurrency(campaignCurrency(c, funding, accountCurrency)) : null;
      const note = "outside_peakhour";
      rows.push({
        id: c.id,
        platformCampaignId: c.id,
        platform: "x",
        name: c.name,
        status: String(c.status).toLowerCase(),
        dailyBudget: currency && Number.isFinite(c.dailyBudgetAmountLocalMicro) ? { value: c.dailyBudgetAmountLocalMicro / 1_000_000, currency } : { absent: "currency_not_recorded" },
        spend: { absent: note },
        outcomes: { absent: note },
        efficiency: { absent: note },
        sales: { absent: note },
        outside: { account: account.id, accountName: account.name },
      });
    }
  }
  return rows;
}
