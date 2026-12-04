import { channelBudget, goalByKey, type CampaignPlan } from "@/lib/api/campaign-plan";
import { parseBrief } from "@/lib/campaign-brief";
import type { SettingRow, SettingsChannelKey } from "@/lib/channel-settings-spec";

/** Where a settings override is kept on the plan. */
export function overrideKey(channel: SettingsChannelKey, rowKey: string): string {
  return `${channel}.${rowKey}`;
}

/**
 * The value a setting row shows for this plan: the merchant's own change first, then what the plan decides (goal, budget, dates,
 * places, landing page), then what Peakhour starts the setting at. Pure, so the plan page and the Settings tab read the same.
 */
export function settingValue(plan: CampaignPlan, channel: SettingsChannelKey, row: SettingRow, money: (n: number) => string): string {
  const own = plan.overrides[overrideKey(channel, row.key)];
  if (own !== undefined && own.trim() !== "") return own;
  switch (row.binds) {
    case "objective":
      return goalByKey(plan.brief.goal).objectives[channel];
    case "budget": {
      const amount = channelBudget(plan, channel);
      return amount > 0 ? `${money(amount)} for this channel (ad spend)` : row.start;
    }
    case "dates":
      return plan.startDate && plan.endDate ? `${plan.startDate} to ${plan.endDate}` : row.start;
    case "locations": {
      const where = parseBrief(plan.brief.text).where;
      return where ?? row.start;
    }
    case "landingUrl":
      return plan.landingUrl.trim() ? plan.landingUrl.trim() : row.start;
    case "name":
      return plan.name;
    default:
      return row.start;
  }
}
