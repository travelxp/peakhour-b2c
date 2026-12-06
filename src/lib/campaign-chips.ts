import type { CampaignPlan, PlanOffer } from "@/lib/api/campaign-plan";
import type { SettingValue, SettingsChannelKey } from "@/lib/channel-settings-spec";

/** What the "+" chips on New campaign collect before there is a plan. Every field is optional: an untouched chip adds nothing. */
export interface DraftChips {
  productIds: string[];
  /** Whole units of the plan's currency. */
  budget?: number;
  offerText: string;
  offer?: PlanOffer;
  /** Places typed when no channel offers an editable location row. */
  whereText: string;
  /** Typed locations, for the channels whose location row is editable: `[channel][rowKey]`. */
  settings: Partial<Record<SettingsChannelKey, Record<string, SettingValue>>>;
  startDate?: string;
  endDate?: string;
}

export const NO_CHIPS: DraftChips = { productIds: [], offerText: "", whereText: "", settings: {} };

/** The sentence with the typed places added in the form the brief reader knows ("... in <where>"), unless it already names a place. */
export function sentenceWithWhere(text: string, whereText: string, alreadyHasWhere: boolean): string {
  const where = whereText.trim();
  if (!where || alreadyHasWhere) return text;
  return `${text.trim()}${text.trim() ? " " : ""}in ${where}`.trim();
}

/** The plan with what the chips collected written onto it. Pure. */
export function applyChips(plan: CampaignPlan, chips: DraftChips): CampaignPlan {
  const offerText = chips.offerText.trim();
  const settings = { ...plan.channelSettings };
  for (const [ch, values] of Object.entries(chips.settings) as Array<[SettingsChannelKey, Record<string, SettingValue>]>) {
    if (Object.keys(values).length) settings[ch] = { ...(settings[ch] ?? {}), ...values };
  }
  const offerKind = chips.offer && chips.offer.kind !== "none" ? chips.offer : undefined;
  return {
    ...plan,
    productIds: chips.productIds.length ? chips.productIds : plan.productIds,
    channelSettings: settings,
    ...(offerKind ? { offer: offerKind } : {}),
    brief: offerText ? { ...plan.brief, offer: offerText } : plan.brief,
    startDate: chips.startDate ?? plan.startDate,
    endDate: chips.endDate ?? plan.endDate,
  };
}
