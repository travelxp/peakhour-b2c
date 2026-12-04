import type { MetaAdSetEdit, MetaCampaignEdit } from "@/lib/api/meta-ads";
import type { GoogleSettingsInput } from "@/lib/api/google-ads";
import type { SettingsChannelKey } from "@/lib/channel-settings-spec";
import { minorUnitExponent } from "@/lib/money";

/** What a running campaign lets Peakhour change today: the fields the per-channel edit routes write. Everything else is read-only. */
export interface CampaignChanges {
  name?: string;
  /** Daily budget, major units. */
  dailyBudget?: number;
  /** Lifetime budget, major units. */
  lifetimeBudget?: number;
  /** `YYYY-MM-DD`; null clears an end date where the channel allows it. */
  endDate?: string | null;
  startDate?: string;
  countries?: string[];
  ageMin?: number;
  ageMax?: number;
}

/** The live values the changes are measured against. */
export interface CampaignCurrent {
  name: string;
  dailyBudget?: number;
  lifetimeBudget?: number;
  endDate?: string | null;
  startDate?: string;
  countries?: string[];
  ageMin?: number;
  ageMax?: number;
}

/** Which of the channel's fields a running campaign can change through the routes that exist. */
export const WRITABLE_FIELDS: Record<SettingsChannelKey, ReadonlyArray<keyof CampaignChanges>> = {
  meta: ["name", "dailyBudget", "lifetimeBudget", "startDate", "endDate", "countries", "ageMin", "ageMax"],
  google: ["name", "dailyBudget", "endDate"],
  linkedin: [],
  x: [],
  tiktok: [],
};

/** A channel reference from the address: `?channel=meta` with the native id, or an id written `meta:123`. */
export function parseCampaignRef(id: string, channelParam: string | null | undefined): { channel: SettingsChannelKey | null; id: string } {
  const decoded = decodeURIComponent(id);
  const m = /^(meta|google|linkedin|x):(.+)$/.exec(decoded);
  if (m) return { channel: m[1] as SettingsChannelKey, id: m[2]! };
  const c = channelParam === "meta" || channelParam === "google" || channelParam === "linkedin" || channelParam === "x" ? channelParam : null;
  return { channel: c, id: decoded };
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

/** Only the fields that differ from the live campaign. */
export function effectiveChanges(changes: CampaignChanges, current: CampaignCurrent): CampaignChanges {
  const out: CampaignChanges = {};
  for (const k of Object.keys(changes) as Array<keyof CampaignChanges>) {
    if (changes[k] === undefined) continue;
    if (!same(changes[k], current[k as keyof CampaignCurrent])) (out as Record<string, unknown>)[k] = changes[k];
  }
  return out;
}

export function changeCount(changes: CampaignChanges, current: CampaignCurrent): number {
  return Object.keys(effectiveChanges(changes, current)).length;
}

/** Money the campaign may spend over its whole run, or the daily figure: used to tell whether a change raises spend. */
export function budgetRaise(changes: CampaignChanges, current: CampaignCurrent): { raises: boolean; from?: number; to?: number; kind?: "daily" | "lifetime"; percent?: number } {
  const pairs: Array<["daily" | "lifetime", number | undefined, number | undefined]> = [
    ["daily", current.dailyBudget, changes.dailyBudget],
    ["lifetime", current.lifetimeBudget, changes.lifetimeBudget],
  ];
  for (const [kind, from, to] of pairs) {
    if (to === undefined || from === undefined || from <= 0) continue;
    if (to > from) return { raises: true, from, to, kind, percent: Math.round(((to - from) / from) * 100) };
  }
  return { raises: false };
}

/** A budget raise above 20% can restart a channel's learning (Meta says so; the prototype carries the same note). */
export function mayRestartLearning(channel: SettingsChannelKey, changes: CampaignChanges, current: CampaignCurrent): boolean {
  const r = budgetRaise(changes, current);
  return channel === "meta" && r.raises && (r.percent ?? 0) > 20;
}

/** Major units to the string of minor units Meta takes. */
export function toMinorString(major: number, currency: string): string {
  return String(Math.round(major * 10 ** minorUnitExponent(currency)));
}

/** The Meta edit bodies for these changes: the campaign takes name and budgets; the ad set takes dates and targeting. */
export function metaEditBodies(changes: CampaignChanges, currency: string): { campaign?: MetaCampaignEdit; adSet?: MetaAdSetEdit } {
  const campaign: MetaCampaignEdit = {};
  if (changes.name !== undefined) campaign.name = changes.name;
  if (changes.dailyBudget !== undefined) campaign.dailyBudget = toMinorString(changes.dailyBudget, currency);
  if (changes.lifetimeBudget !== undefined) campaign.lifetimeBudget = toMinorString(changes.lifetimeBudget, currency);
  const adSet: MetaAdSetEdit = {};
  if (changes.startDate !== undefined) adSet.startTime = `${changes.startDate}T00:00:00`;
  if (changes.endDate) adSet.endTime = `${changes.endDate}T23:59:00`;
  const targeting: NonNullable<MetaAdSetEdit["targeting"]> = {};
  if (changes.countries !== undefined) targeting.countries = changes.countries;
  if (changes.ageMin !== undefined) targeting.ageMin = changes.ageMin;
  if (changes.ageMax !== undefined) targeting.ageMax = changes.ageMax;
  if (Object.keys(targeting).length) adSet.targeting = targeting;
  return { ...(Object.keys(campaign).length ? { campaign } : {}), ...(Object.keys(adSet).length ? { adSet } : {}) };
}

/** The Google settings body for these changes. */
export function googleSettingsBody(changes: CampaignChanges): GoogleSettingsInput {
  const body: GoogleSettingsInput = {};
  if (changes.name !== undefined) body.name = changes.name;
  if (changes.dailyBudget !== undefined) body.dailyBudget = { amount: changes.dailyBudget };
  if (changes.endDate !== undefined) body.endDate = changes.endDate;
  return body;
}

/** The channel's own ad manager, for "Change in <name>". */
export const AD_MANAGER: Record<SettingsChannelKey, { name: string; url: string }> = {
  meta: { name: "Meta Ads Manager", url: "https://adsmanager.facebook.com/adsmanager/manage/campaigns" },
  google: { name: "Google Ads", url: "https://ads.google.com/aw/campaigns" },
  linkedin: { name: "LinkedIn Campaign Manager", url: "https://www.linkedin.com/campaignmanager" },
  x: { name: "X Ads", url: "https://ads.x.com" },
  tiktok: { name: "TikTok Ads Manager", url: "https://ads.tiktok.com" },
};

/** The change fields a spec row maps to for a channel's running campaign. Empty: the row is read-only ("Change in <ads manager>"). */
export function fieldsForRow(channel: SettingsChannelKey, rowKey: string, current: CampaignCurrent): Array<keyof CampaignChanges> {
  const writable = new Set<keyof CampaignChanges>(WRITABLE_FIELDS[channel]);
  const pick = (fields: Array<keyof CampaignChanges>) => fields.filter((f) => writable.has(f));
  if (channel === "meta") {
    if (rowKey === "budget") return pick([current.lifetimeBudget !== undefined && current.dailyBudget === undefined ? "lifetimeBudget" : "dailyBudget"]);
    if (rowKey === "schedule") return pick(["startDate", "endDate"]);
    if (rowKey === "locations") return pick(["countries"]);
    if (rowKey === "age_gender_language") return pick(["ageMin", "ageMax"]);
  }
  if (channel === "google") {
    if (rowKey === "budget") return pick(["dailyBudget"]);
    if (rowKey === "dates") return pick(["endDate"]);
  }
  return [];
}

/** Today to `endDate` inclusive, whole days; null when there is no end date or it has passed. */
export function daysLeft(endDate: string | null | undefined, today: Date): number | null {
  if (!endDate) return null;
  const end = Date.parse(`${endDate}T00:00:00Z`);
  const now = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  if (Number.isNaN(end) || end < now) return null;
  return Math.round((end - now) / 86_400_000) + 1;
}

/** The most extra a budget raise can spend before the campaign ends (the daily raise times the days left; a lifetime raise as is). Null when unknown. */
export function extraSpend(changes: CampaignChanges, current: CampaignCurrent, today: Date): number | null {
  const r = budgetRaise(changes, current);
  if (!r.raises || r.from === undefined || r.to === undefined) return 0;
  if (r.kind === "lifetime") return r.to - r.from;
  const left = daysLeft(changes.endDate !== undefined ? changes.endDate : current.endDate, today);
  return left === null ? null : (r.to - r.from) * left;
}
