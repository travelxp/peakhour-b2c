/**
 * Campaigns made from a plan, grouped under it (Console redesign phase 4, G8). A plan that was started leaves one campaign per channel (Google may leave several); the
 * Campaigns list shows them together under the plan's name. A campaign is matched by what the api recorded at Start (`platformCampaignId`, `campaignId`, `campaignIds`), always on
 * its own channel, so a campaign of another channel that happens to share an id is never pulled in. A plan with no matching campaign in the list is not shown as a group.
 */

import type { CampaignPlan, PlanChannelResult } from "@/lib/api/campaign-plan";
import type { SettingsChannelKey } from "@/lib/channel-settings-spec";
import { figureValue } from "@/lib/growth-v2-figure";
import { PLATFORM_PANEL, moneyCurrency, type CampaignRow } from "@/lib/growth-console";

export interface PlanGroup {
  plan: CampaignPlan;
  items: Array<{ channel: SettingsChannelKey; row: CampaignRow; result: PlanChannelResult }>;
  /** Total spend of its campaigns, when they all report it in one currency; otherwise absent (never a sum across currencies). */
  spend?: { value: number; currency: string };
}

/** The ids one channel result stands for. */
function idsOf(c: PlanChannelResult): string[] {
  return [c.platformCampaignId, c.campaignId, ...(c.campaignIds ?? [])].filter((x): x is string => typeof x === "string" && x !== "");
}

export const rowKey = (row: Pick<CampaignRow, "platform" | "id">): string => `${PLATFORM_PANEL[row.platform]}:${row.id}`;

/**
 * ★DOES ANYTHING NARROW THE CAMPAIGNS LIST? (round 11) A platform chip or Running, a search, a More-filter (status or goal), an ad account, or a window other than the default. While it does, a starting plan's
 * header-only group is not drawn: its campaigns may only be filtered out, and an empty group would say nothing is made.
 */
export function isListNarrowed(f: { filter: string; search: string; more: { status?: unknown; goal?: unknown }; account: string; onDefaultWindow: boolean }): boolean {
  return f.filter !== "all" || f.search.trim() !== "" || !!f.more.status || !!f.more.goal || f.account !== "" || !f.onDefaultWindow;
}

/** A channel result that made a campaign on the platform (it may still be paused, or need rolling back by hand): the plan has something made. */
const MADE_STATES: ReadonlySet<string> = new Set(["started", "created_paused", "rollback_failed"]);
export const hasMadeChannel = (plan: Pick<CampaignPlan, "start">): boolean => (plan.start?.channels ?? []).some((c) => MADE_STATES.has(c.state));

/**
 * `listEmptyStarting` (default true): a `starting` plan with no campaign rows is listed as a header-only group. The screen passes false while a filter, a search or a window narrows the list: an
 * empty group there would say nothing is made when its campaigns are only filtered out (round 11).
 */
export function groupByPlan(rows: readonly CampaignRow[], plans: readonly CampaignPlan[], opts: { listEmptyStarting?: boolean } = {}): { groups: PlanGroup[]; rest: CampaignRow[] } {
  // A row is found by Peakhour's row id or by the platform's own campaign id, whichever Start recorded.
  const byKey = new Map<string, CampaignRow>();
  for (const r of rows) {
    byKey.set(rowKey(r), r);
    if (r.platformCampaignId) byKey.set(`${PLATFORM_PANEL[r.platform]}:${r.platformCampaignId}`, r);
  }
  const taken = new Set<string>();
  const groups: PlanGroup[] = [];
  for (const plan of plans) {
    if (!plan.start || (plan.status !== "started" && plan.status !== "start_failed" && plan.status !== "starting")) continue;
    const items: PlanGroup["items"] = [];
    for (const result of plan.start.channels) {
      for (const id of idsOf(result)) {
        const k = `${result.channel}:${id}`;
        const row = byKey.get(k);
        if (!row || taken.has(rowKey(row))) continue;
        taken.add(rowKey(row));
        items.push({ channel: result.channel, row, result });
      }
    }
    // A campaign the plan made carries the plan's id: one an earlier Start left paused stays under the plan's guard and result, even when a later Retry's record no longer names it.
    for (const row of rows) {
      if (row.planId !== plan.id || taken.has(rowKey(row))) continue;
      const channel = PLATFORM_PANEL[row.platform];
      taken.add(rowKey(row));
      items.push({ channel, row, result: plan.start.channels.find((c) => c.channel === channel) ?? { channel, state: "created_paused", campaignId: row.id } });
    }
    // ★A `starting` plan with no campaign rows yet is still listed, as a header-only group (round 11): a fresh Start is always visible, never missing until its first channel answers.
    if (items.length === 0 && !(plan.status === "starting" && opts.listEmptyStarting !== false)) continue;
    const spends = items.map((i) => i.row.spend);
    const values = spends.map(figureValue);
    const currencies = new Set(spends.map((s) => moneyCurrency(s)));
    const complete = values.every((v) => v !== undefined) && currencies.size === 1;
    groups.push({ plan, items, ...(complete ? { spend: { value: values.reduce<number>((a, v) => a + (v ?? 0), 0), currency: [...currencies][0]! } } : {}) });
  }
  return { groups, rest: rows.filter((r) => !taken.has(rowKey(r))) };
}
