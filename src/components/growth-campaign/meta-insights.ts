import type { MetaAdInsights } from "@/lib/api/meta-ads";
import { formatMetaMoney, metaFigureText, metaKpiState, metaResultsText, type MetaKpiState } from "@/lib/meta-ads-view";
import { fmtNum } from "@/lib/number-format";

/** The one line on a row Peakhour did not make: Pause, Resume and Edit are not offered, because the api would refuse them. */
export const META_OUTSIDE_PEAKHOUR = "Made outside Peakhour. Change it in Meta Ads Manager.";

/** The figures of one ad set or ad for the window, in words: absent is "No figures" or "Unavailable", never 0. */
export interface AdFigures {
  spend: string;
  impressions: string;
  reach: string;
  clicks: string;
  results: string;
  /** One line: "Spend ₹1,200 · Impressions 9,000 · Reach 4,100 · Clicks 210 · Results 12". */
  line: string;
}

/** The state of a level's insights read, by the same rule as the old panel's cards (a failed read is "Unavailable", an unfinished one is blank). */
export function levelState(q: { isPending: boolean; isError: boolean; hasData: boolean }): MetaKpiState {
  return metaKpiState({ campaignsPending: false, campaignsError: false, campaignCount: 1, insightsPending: q.isPending, insightsError: q.isError && !q.hasData });
}

export function figuresOf(state: MetaKpiState, row: Pick<MetaAdInsights, "spend" | "impressions" | "reach" | "clicks" | "results"> | undefined, currency: string | undefined): AdFigures {
  const num = (n: number) => fmtNum(n);
  const f = {
    spend: metaFigureText(state, row?.spend, (n) => formatMetaMoney(n, currency)),
    impressions: metaFigureText(state, row?.impressions, num),
    reach: metaFigureText(state, row?.reach, num),
    clicks: metaFigureText(state, row?.clicks, num),
    results: metaResultsText(state, row?.results, num),
  };
  return { ...f, line: `Spend ${f.spend} · Impressions ${f.impressions} · Reach ${f.reach} · Clicks ${f.clicks} · Results ${f.results}` };
}
