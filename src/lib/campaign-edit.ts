import type { SettingRow, SettingsChannelKey } from "@/lib/channel-settings-spec";

/** Google's networks, the same value as the spec row `networks`: "search" (always on), "search_partners", "display". */
export type NetworkChoice = string[];
/** Google's bidding as the api writes it. `target`: the campaign's currency for a Target CPA; a ratio for a Target ROAS. */
export interface BiddingChoice {
  strategy: "MAXIMIZE_CONVERSIONS" | "TARGET_CPA" | "TARGET_ROAS";
  form: "standard" | "portfolio";
  target?: number;
}

/** What a running campaign lets Peakhour change: the fields the api's campaign-edit route writes through the channel's own routes (`GET /v1/growth/campaign-edit/:channel/settings` lists them). Everything else is read-only. */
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
  /** Google only. */
  network?: NetworkChoice;
  bidding?: BiddingChoice;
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
  network?: NetworkChoice;
  bidding?: BiddingChoice;
}

/** Which of the channel's fields a running campaign can change through the routes that exist. */
export const WRITABLE_FIELDS: Record<SettingsChannelKey, ReadonlyArray<keyof CampaignChanges>> = {
  meta: ["name", "dailyBudget", "lifetimeBudget", "startDate", "endDate", "countries", "ageMin", "ageMax"],
  google: ["name", "dailyBudget", "endDate", "network", "bidding"],
  linkedin: [],
  x: [],
  // TikTok writes ONE budget (its `budget` setting): the page shows it as the lifetime figure when the campaign has one, else the daily one (see `fieldsForRow`, `changesToBody`).
  tiktok: ["dailyBudget", "lifetimeBudget"],
};

/** A channel reference from the address: `?channel=meta` with the native id, or an id written `meta:123`. */
export function parseCampaignRef(id: string, channelParam: string | null | undefined): { channel: SettingsChannelKey | null; id: string } {
  const decoded = decodeURIComponent(id);
  const m = /^(meta|google|linkedin|x|tiktok):(.+)$/.exec(decoded);
  if (m) return { channel: m[1] as SettingsChannelKey, id: m[2]! };
  const c = channelParam === "meta" || channelParam === "google" || channelParam === "linkedin" || channelParam === "x" || channelParam === "tiktok" ? channelParam : null;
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

/**
 * What can restart the channel's learning: a Meta budget raise above 20%, a changed Meta audience, a new Google bidding strategy. The api answers the
 * same question on a dry run (the authority, shown in the review); this one drives the banner above the page while changes are being made.
 */
export function mayRestartLearning(channel: SettingsChannelKey, changes: CampaignChanges, current: CampaignCurrent): boolean {
  const r = budgetRaise(changes, current);
  if (channel === "meta") return (r.raises && (r.percent ?? 0) > 20) || changes.countries !== undefined || changes.ageMin !== undefined || changes.ageMax !== undefined;
  if (channel === "google") return changes.bidding !== undefined;
  return false;
}

/** One setting of a batched save, in the units the page shows: what it is now and what it should become. */
export interface SettingChangeBody {
  /** A field of the page's own editors, or the api setting key of a row edited through its spec editor. */
  setting: string;
  from: unknown;
  to: unknown;
}

/**
 * The batched save body for `POST /v1/growth/campaign-edit/:channel/:id/edit`: every changed field with what it was (so the change can be undone for
 * 24 hours). Budgets are in major units; the api writes them in the channel's smallest unit using `currency`. A missing current value is `null`.
 */
export function changesToBody(changes: CampaignChanges, current: CampaignCurrent, channel?: SettingsChannelKey): SettingChangeBody[] {
  return (Object.keys(changes) as Array<keyof CampaignChanges>)
    .filter((k) => changes[k] !== undefined)
    // ★TikTok has one budget setting; either figure is sent as `budget`.
    .map((k) => ({ setting: channel === "tiktok" && (k === "dailyBudget" || k === "lifetimeBudget") ? "budget" : k, from: current[k as keyof CampaignCurrent] ?? null, to: changes[k] }));
}

/** The channel's own ad manager, for "Change in <name>". */
export const AD_MANAGER: Record<SettingsChannelKey, { name: string; url: string }> = {
  meta: { name: "Meta Ads Manager", url: "https://adsmanager.facebook.com/adsmanager/manage/campaigns" },
  google: { name: "Google Ads", url: "https://ads.google.com/aw/campaigns" },
  linkedin: { name: "LinkedIn Campaign Manager", url: "https://www.linkedin.com/campaignmanager" },
  x: { name: "X Ads", url: "https://ads.x.com" },
  tiktok: { name: "TikTok Ads Manager", url: "https://ads.tiktok.com" },
};

/**
 * The change fields a spec row maps to for a channel's running campaign: the row's `liveKeys` (the api's campaign-edit setting keys, which are the fields of
 * `CampaignChanges`), kept to what the page can write today. Empty unless the row is `editableLive`: then it is read-only ("Change in <ads manager>").
 * A row that lists both budgets is the one the campaign holds (a lifetime budget with no daily one is the lifetime one).
 */
export function fieldsForRow(channel: SettingsChannelKey, row: Pick<SettingRow, "editableLive" | "liveKeys">, current: CampaignCurrent, writableFields: ReadonlyArray<keyof CampaignChanges> = WRITABLE_FIELDS[channel]): Array<keyof CampaignChanges> {
  if (!row.editableLive) return [];
  // TikTok's live-edit key is `budget`: the campaign's lifetime total when it has one, else its daily amount.
  if (channel === "tiktok") return (row.liveKeys ?? []).includes("budget") ? [current.lifetimeBudget !== undefined ? "lifetimeBudget" : "dailyBudget"] : [];
  const writable = new Set<string>(writableFields);
  let keys = (row.liveKeys ?? []).filter((k): k is keyof CampaignChanges => writable.has(k));
  if (keys.includes("dailyBudget") && keys.includes("lifetimeBudget")) {
    const lifetimeOnly = current.lifetimeBudget !== undefined && current.dailyBudget === undefined;
    keys = keys.filter((k) => k !== (lifetimeOnly ? "dailyBudget" : "lifetimeBudget"));
  }
  return keys;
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

/** The change keys this page has a typed live editor and a live value for. Any other key a channel lane makes writable is an "extra": the spec row's own editor, from the plan's value. */
export const KNOWN_LIVE_KEYS: ReadonlySet<string> = new Set(["name", "dailyBudget", "lifetimeBudget", "endDate", "startDate", "countries", "ageMin", "ageMax", "network", "bidding", "budget"]);

/**
 * The fields of the page's own live editors that the api says this channel can write now. Before the api has answered (`apiKeys` undefined) it is the page's own list for the
 * channel; once it has, it is the api's list, so a field a channel lane lights up (or takes away) follows the api and not this file.
 */
export function writableFieldsFor(channel: SettingsChannelKey, apiKeys: readonly string[] | undefined): Array<keyof CampaignChanges> {
  if (!apiKeys) return [...WRITABLE_FIELDS[channel]];
  const keys = new Set(apiKeys);
  const out = (["name", "dailyBudget", "lifetimeBudget", "startDate", "endDate", "countries", "ageMin", "ageMax", "network", "bidding"] as const).filter((k) => keys.has(k));
  // TikTok writes one `budget`, shown as the lifetime or the daily figure.
  return channel === "tiktok" && keys.has("budget") ? [...out, "dailyBudget", "lifetimeBudget"].filter((k, i, a) => a.indexOf(k) === i) as Array<keyof CampaignChanges> : [...out];
}

/**
 * The one api setting key a spec row writes through its own typed editor, when the page has no live editor for it: the row is `editableLive`, names exactly one key that the api
 * lists as writable now, and the page's own editors do not cover it. Undefined otherwise (the row then reads "Change in <ads manager>" or uses the live editors).
 */
export function extraKeyFor(row: Pick<SettingRow, "editableLive" | "liveKeys" | "availability">, apiKeys: readonly string[] | undefined): string | undefined {
  if (!row.editableLive || !apiKeys) return undefined;
  const keys = (row.liveKeys ?? []).filter((k) => apiKeys.includes(k));
  if (keys.length !== 1) return undefined;
  return KNOWN_LIVE_KEYS.has(keys[0]!) ? undefined : keys[0];
}
