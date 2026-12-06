import { channelBudget, goalByKey, type CampaignPlan } from "@/lib/api/campaign-plan";
import { parseBrief } from "@/lib/campaign-brief";
import type { DateRangeValue, KeywordsValue, LocationEntry, LocationsValue, PickedValue, ScheduleValue, SettingOption, SettingRow, SettingValue, SettingsChannelKey } from "@/lib/channel-settings-spec";

/** The value the merchant set on the plan for this row, or undefined when none. */
export function ownValue(plan: CampaignPlan, channel: SettingsChannelKey, row: SettingRow): SettingValue | undefined {
  return plan.channelSettings?.[channel]?.[row.key];
}

/** A new plan with one setting value set (`undefined` clears it, back to what the plan or Peakhour decides). */
export function withSettingValue(plan: CampaignPlan, channel: SettingsChannelKey, key: string, value: SettingValue | undefined): Pick<CampaignPlan, "channelSettings"> {
  const mine = { ...(plan.channelSettings?.[channel] ?? {}) };
  if (value === undefined) delete mine[key];
  else mine[key] = value;
  const next = { ...(plan.channelSettings ?? {}) };
  if (Object.keys(mine).length === 0) delete next[channel];
  else next[channel] = mine;
  return { channelSettings: next };
}

const optionLabel = (options: SettingOption[] | undefined, v: string) => options?.find((o) => o.value === v)?.label ?? v;
const place = (e: LocationEntry) => (e.radiusKm ? `${e.name} (${e.radiusKm} km)` : e.name);

/** A typed value in words, for the line a closed row shows. */
export function valueText(row: SettingRow, v: SettingValue, money: (n: number) => string): string {
  switch (row.type) {
    case "enum": return optionLabel(row.options, String(v));
    case "multi_enum": case "text_list": case "products": return (Array.isArray(v) ? v : []).map((x) => (row.type === "multi_enum" ? optionLabel(row.options, x) : x)).join(", ") || "None";
    case "money": return money(Number(v));
    case "number": return String(v);
    case "toggle": return v === true ? "On" : "Off";
    case "date": case "text": case "url": return String(v);
    case "daterange": { const r = v as DateRangeValue; return `${r.start} to ${r.end}`; }
    case "locations": {
      const l = v as LocationsValue;
      const inc = l.include.map(place).join(", ");
      const exc = l.exclude.length ? `, not ${l.exclude.map(place).join(", ")}` : "";
      return (inc || "Nowhere yet") + exc;
    }
    case "audiences": { const a = v as { include: string[]; exclude: string[] }; return `${a.include.length} included, ${a.exclude.length} left out`; }
    case "keywords": { const k = v as KeywordsValue; return `${k.keywords.length} keywords, ${k.negatives.length} negatives`; }
    case "post": case "form": { const p = v as PickedValue; return p.label ?? p.id; }
    case "schedule": { const s = v as ScheduleValue; return s.slots.length ? `${s.slots.length} hours a week` : "All hours"; }
  }
}

/**
 * The value a setting row shows for this plan: the plan's own typed value first (`plan.channelSettings`), then what the plan decides (goal,
 * budget, dates, places, landing page), then the row's `startText`. Pure, so the plan page and the Settings tab read the same.
 */
export function settingValue(plan: CampaignPlan, channel: SettingsChannelKey, row: SettingRow, money: (n: number) => string): string {
  const own = ownValue(plan, channel, row);
  if (own !== undefined) return valueText(row, own, money);
  switch (row.binds) {
    case "objective":
      return goalByKey(plan.brief.goal).objectives[channel];
    case "budget": {
      const amount = channelBudget(plan, channel);
      return amount > 0 ? `${money(amount)} for this channel (ad spend)` : row.startText;
    }
    case "dates":
      return plan.startDate && plan.endDate ? `${plan.startDate} to ${plan.endDate}` : row.startText;
    case "locations": {
      const where = parseBrief(plan.brief.text).where;
      return where ?? row.startText;
    }
    case "landingUrl":
      return plan.landingUrl.trim() ? plan.landingUrl.trim() : row.startText;
    case "name":
      return plan.name;
    default:
      return row.startText;
  }
}
