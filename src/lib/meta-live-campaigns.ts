import type { MetaAdAccount, MetaAdInsights, MetaCampaign } from "@/lib/api/meta-ads";
import type { CampaignRow } from "@/lib/growth-console";
import { metaMinorToMajor } from "@/lib/meta-ads-view";

/** One ad account's live campaigns, as the Campaigns table's hook reads them. Only accounts the business has enabled are read; `pauseOnly` stays for a row whose own data says so. */
export interface MetaAccountRead {
  account: Pick<MetaAdAccount, "id" | "name" | "currency">;
  campaigns: readonly MetaCampaign[];
  pauseOnly: boolean;
}

/** What Meta says now about a table row's campaign: the account it is in and whether the row can be switched. */
export interface MetaLive {
  account: string;
  accountName: string;
  /** Meta's own status word, upper case: ACTIVE, PAUSED, ... */
  status: string;
  pauseOnly: boolean;
}

export const META_OUTSIDE_NOTE = "Made in Meta Ads Manager. Peakhour does not count its results.";

/** The statuses Meta reports that override Peakhour's own (a deleted campaign is not listed at all). */
const META_STOPPED: ReadonlySet<string> = new Set(["PAUSED", "ARCHIVED", "DELETED"]);

/** Peakhour's own row words for a campaign that is not running. */
const PEAKHOUR_STOPPED = /pause|ended|complete|archiv/i;

/** The key a row is known by in the live map. */
export const metaLiveKey = (row: Pick<CampaignRow, "platform" | "id">): string => `${row.platform}:${row.id}`;

/**
 * The Campaigns table's Instagram and Facebook rows, made live. Peakhour's own rows (its list, from its records) take the status Meta reports now and say which ad account they are in; a
 * campaign Meta lists that Peakhour has no record of (made in Meta Ads Manager), in an account this business has enabled, becomes an extra row marked `outside`, with the window's spend when Meta
 * gave it; its row actions are Pause only (it is not Peakhour's to start). ★Meta's status replaces Peakhour's when Meta reports paused or archived, and when Meta says active while Peakhour
 * says paused or ended; otherwise Peakhour's own words (learning, over target, limited) say more than Meta's "active" and are kept.
 * ★A figure Peakhour does not hold is absent with a sentence, never 0. A campaign deleted in Meta is not listed.
 */
export function mergeMetaLive(base: readonly CampaignRow[], reads: readonly MetaAccountRead[], insights: ReadonlyMap<string, Pick<MetaAdInsights, "spend">>): { rows: CampaignRow[]; live: Map<string, MetaLive> } {
  const liveById = new Map<string, { c: MetaCampaign; r: MetaAccountRead }>();
  for (const r of reads) for (const c of r.campaigns) if (c.status !== "DELETED") liveById.set(c.id, { c, r });
  const live = new Map<string, MetaLive>();
  const seen = new Set<string>();
  const rows = base.map((row): CampaignRow => {
    const hit = row.platform === "meta" && row.platformCampaignId ? liveById.get(row.platformCampaignId) : undefined;
    if (!hit) return row;
    seen.add(hit.c.id);
    live.set(metaLiveKey(row), { account: hit.r.account.id, accountName: hit.r.account.name, status: hit.c.status, pauseOnly: hit.r.pauseOnly });
    // Meta's word wins when it says the campaign is stopped, and when Peakhour's row says paused or ended but Meta says it is running (so the pill and the Pause / Switch on button agree).
    return META_STOPPED.has(hit.c.status) || (hit.c.status === "ACTIVE" && PEAKHOUR_STOPPED.test(row.status)) ? { ...row, status: hit.c.status.toLowerCase() } : row;
  });
  for (const [id, { c, r }] of liveById) {
    if (seen.has(id) || c.onRecord !== false) continue;
    const currency = r.account.currency;
    const budget = metaMinorToMajor(c.dailyBudget, currency);
    const spend = insights.get(id)?.spend;
    const absent = { absent: META_OUTSIDE_NOTE };
    const row: CampaignRow = {
      id,
      platformCampaignId: id,
      platform: "meta",
      name: c.name,
      status: c.status.toLowerCase(),
      dailyBudget: budget !== undefined && budget > 0 && currency ? { value: budget, currency } : { absent: "no_daily_budget" },
      spend: spend !== undefined && currency ? { value: spend, currency } : absent,
      outcomes: absent,
      efficiency: absent,
      sales: absent,
      outside: { account: r.account.id, accountName: r.account.name },
    } as CampaignRow;
    rows.push(row);
    live.set(metaLiveKey(row), { account: r.account.id, accountName: r.account.name, status: c.status, pauseOnly: r.pauseOnly });
  }
  return { rows, live };
}

/** The rows an account filter leaves in: another channel's rows always; a Meta row only when it is in that account (a Meta row Meta did not list is in no account). */
export function filterByMetaAccount(rows: readonly CampaignRow[], live: ReadonlyMap<string, MetaLive>, account: string): CampaignRow[] {
  if (!account) return [...rows];
  // A drafted plan waiting on you has no campaign on any channel yet, so it is in no account and no account filter leaves it out.
  return rows.filter((r) => r.waiting !== undefined || r.platform !== "meta" || live.get(metaLiveKey(r))?.account === account);
}
