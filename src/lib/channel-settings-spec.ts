/**
 * Every setting each ad channel offers, as the api answers it (`GET /v1/growth/plans/settings-spec`). The api owns the rows (Console redesign
 * phase 4, G0); this file holds NO copy of them: it types the answer and gives the pure helpers the plan page and the Settings tab read through.
 * The query hook is `useChannelSettingsSpec` (hooks/use-channel-settings-spec.ts).
 *
 * The value shape each row `type` carries is declared here (the api validates the same shapes with zod); the editor for a type lives in
 * components/growth-campaign/setting-editors.
 */

import type { ChannelKey } from "@/lib/channel-catalogue";

export type SettingsChannelKey = "meta" | "google" | "linkedin" | "x" | "tiktok";
export const SETTINGS_CHANNEL_ORDER: readonly SettingsChannelKey[] = ["meta", "google", "linkedin", "x", "tiktok"];

export type SettingType =
  | "enum" | "multi_enum" | "money" | "number" | "date" | "daterange" | "text" | "text_list"
  | "url" | "locations" | "audiences" | "keywords" | "products" | "post" | "form" | "schedule" | "toggle";

/** `locked`: the channel will not allow a change once it runs. `learn`: changing it restarts the channel's learning. `check`: confirm against the channel's docs. */
export type SettingFlag = "locked" | "learn" | "check";
export type SettingAvailability = "editable" | "read_only" | "not_offered";
export type PlanBinding = "objective" | "budget" | "dates" | "locations" | "ageRange" | "landingUrl" | "name";

export interface SettingOption { value: string; label: string; note?: string }
export interface SettingBounds { min?: number; max?: number; maxItems?: number; maxLength?: number; /** A number row that takes whole numbers only. */ integer?: boolean }

export type LocationKind = "country" | "region" | "city" | "postcode" | "pin";
export interface LocationEntry { kind: LocationKind; key: string; name: string; radiusKm?: number; country?: string }
export interface LocationsValue { include: LocationEntry[]; exclude: LocationEntry[] }
export interface AudiencesValue { include: string[]; exclude: string[] }
export type KeywordMatch = "broad" | "phrase" | "exact";
export interface KeywordEntry { text: string; match: KeywordMatch }
export interface KeywordsValue { keywords: KeywordEntry[]; negatives: KeywordEntry[] }
export interface PickedValue { id: string; label?: string }
export interface ScheduleSlot { day: number; hour: number; bidPercent?: number }
export interface ScheduleValue { slots: ScheduleSlot[] }
export interface DateRangeValue { start: string; end: string }

export type SettingValue = string | number | boolean | string[] | LocationsValue | AudiencesValue | KeywordsValue | PickedValue | ScheduleValue | DateRangeValue;

export interface SettingRow {
  key: string;
  group: string;
  label: string;
  type: SettingType;
  options?: SettingOption[];
  bounds?: SettingBounds;
  /** The typed value Peakhour starts at; null when it starts unset. */
  default: SettingValue | null;
  /** What Peakhour starts this at, in words. */
  startText: string;
  also?: string;
  availability: SettingAvailability;
  flags: SettingFlag[];
  /** A running campaign's setting can be written (see `liveKeys`). */
  editableLive: boolean;
  /** The campaign-edit setting keys (fields of `CampaignChanges`) that write this row on a running campaign. */
  liveKeys?: string[];
  reason?: string;
  binds?: PlanBinding;
  link?: { label: string; href: string };
  docs?: string;
  /** The day the channel's docs were read for this row (YYYY-MM-DD). */
  checkedAt?: string;
  /** `secondary`: read from a secondary source, not the channel's own api page. */
  readFrom?: "secondary";
}

export interface ChannelSpec {
  key: SettingsChannelKey;
  /** The tab label: apps, not companies. */
  label: string;
  logos: ChannelKey[];
  manager: string;
  available: boolean;
  unavailableReason?: string;
  groups: string[];
  rows: SettingRow[];
  /** The channel api version the rows were checked against, its docs page and the day it was read (kept in the database; absent when the api has none). */
  apiVersion?: string;
  docsUrl?: string;
  checkedAt?: string;
  readFrom?: "secondary";
}

export interface SettingsSpecAnswer { channels: ChannelSpec[] }
export type SpecMap = Partial<Record<SettingsChannelKey, ChannelSpec>>;

/** The api's answer keyed by channel, in the page's tab order; a channel the api does not list is absent. */
export function specByChannel(answer: SettingsSpecAnswer | undefined): SpecMap {
  const out: SpecMap = {};
  for (const c of answer?.channels ?? []) if ((SETTINGS_CHANNEL_ORDER as readonly string[]).includes(c.key)) out[c.key] = c;
  return out;
}

/** Every row of a channel, in the api's order. */
export function specRows(spec: SpecMap, channel: SettingsChannelKey): SettingRow[] {
  return spec[channel]?.rows ?? [];
}

/** A channel's rows under their group headings, in the api's group order (a group with no row is dropped). */
export function groupedRows(spec: ChannelSpec): Array<{ title: string; rows: SettingRow[] }> {
  const titles = [...spec.groups];
  for (const r of spec.rows) if (!titles.includes(r.group)) titles.push(r.group);
  return titles.map((title) => ({ title, rows: spec.rows.filter((r) => r.group === title) })).filter((g) => g.rows.length > 0);
}

/** Rows that offer a retired option (must be empty: rule E14). A guard for a test; the api runs the same check. */
export function retiredOptionsOffered(spec: SpecMap): Array<{ channel: SettingsChannelKey; row: string }> {
  const retired: Array<{ channel: SettingsChannelKey; label: RegExp }> = [
    { channel: "meta", label: /detailed.targeting.exclusion|exclude.*(interest|behaviou?r)/i },
    { channel: "meta", label: /explore/i },
    { channel: "google", label: /search.*language targeting|language targeting.*search/i },
  ];
  const out: Array<{ channel: SettingsChannelKey; row: string }> = [];
  for (const { channel, label } of retired) {
    for (const r of specRows(spec, channel)) {
      if (r.availability === "not_offered") continue;
      if (label.test(r.label) || (r.also && label.test(r.also) && !/no longer allows|retired/i.test(r.also))) out.push({ channel, row: r.key });
    }
  }
  return out;
}

/** The words for a flag, shown as a pill (words beside colour, rule E12). */
export const FLAG_WORDS: Record<SettingFlag, { tone: "lock" | "learn" | "high"; text: string; editText: string }> = {
  locked: { tone: "lock", text: "Locked after start", editText: "Locked" },
  learn: { tone: "learn", text: "Restarts learning", editText: "Restarts learning" },
  check: { tone: "high", text: "Check", editText: "Check" },
};

/** The way out for a setting the channel locks once it runs. */
export function lockedWayOut(): string {
  return "The channel does not allow changing it once the campaign runs. Start a new campaign to use another one.";
}

/** The channel a plan app key belongs to. Instagram and Facebook are one Meta campaign; Google Search and Shopping are Google. */
export function settingsChannelForApp(appKey: string): SettingsChannelKey | null {
  switch (appKey) {
    case "instagram":
    case "facebook":
    case "messenger":
    case "threads":
    case "whatsapp_status":
      return "meta";
    case "google_search":
    case "google_shopping":
    case "youtube":
      return "google";
    case "linkedin":
      return "linkedin";
    case "x":
      return "x";
    case "tiktok":
      return "tiktok";
    default:
      return null;
  }
}
