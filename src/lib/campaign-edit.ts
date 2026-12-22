import type { SettingRow, SettingValue, SettingsChannelKey } from "@/lib/channel-settings-spec";

/** Google's networks, the same value as the spec row `networks`: "search" (always on), "search_partners", "display". */
export type NetworkChoice = string[];
/** Google's bidding as the api writes it. `target`: the campaign's currency for a Target CPA; a ratio for a Target ROAS. */
export interface BiddingChoice {
  strategy: "MAXIMIZE_CONVERSIONS" | "TARGET_CPA" | "TARGET_ROAS";
  form: "standard" | "portfolio";
  target?: number;
}

/** LinkedIn's bidding as its live edit takes it (`{mode, amount}`): maximum delivery takes no amount, every other mode needs one. */
export interface LinkedInBidding {
  mode: "MAXIMUM_DELIVERY" | "COST_CAP" | "TARGET_COST" | "MANUAL";
  amount?: number;
}
export const LINKEDIN_BID_MODES: Array<{ value: LinkedInBidding["mode"]; label: string }> = [
  { value: "MAXIMUM_DELIVERY", label: "Maximum delivery" },
  { value: "COST_CAP", label: "Cost cap" },
  { value: "TARGET_COST", label: "Target cost" },
  { value: "MANUAL", label: "Manual bid" },
];
/** A LinkedIn bidding value, as opposed to Google's. */
export const isLinkedInBidding = (b: unknown): b is LinkedInBidding => typeof b === "object" && b !== null && "mode" in b;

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
  bidding?: BiddingChoice | LinkedInBidding;
}

/** The live values the changes are measured against. */
export interface CampaignCurrent {
  name: string;
  dailyBudget?: number;
  lifetimeBudget?: number;
  endDate?: string | null;
  startDate?: string;
  /** X, TikTok and LinkedIn: when it started as a moment (an ISO time), for the header's "running since" in the business's own day. */
  startMoment?: string;
  countries?: string[];
  ageMin?: number;
  ageMax?: number;
  network?: NetworkChoice;
  bidding?: BiddingChoice | LinkedInBidding;
}

/** Which of the channel's fields a running campaign can change through the routes that exist. */
export const WRITABLE_FIELDS: Record<SettingsChannelKey, ReadonlyArray<keyof CampaignChanges>> = {
  meta: ["name", "dailyBudget", "lifetimeBudget", "startDate", "endDate", "countries", "ageMin", "ageMax"],
  google: ["name", "dailyBudget", "endDate", "network", "bidding"],
  linkedin: [],
  // X: name, both budgets, the dates (the api's `PATCH /v1/x/ads/campaigns/:id/details`, `/budget`). The bid is a spec row's own editor.
  x: ["name", "dailyBudget", "lifetimeBudget", "startDate", "endDate"],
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
  if (channel === "google" || channel === "linkedin") return changes.bidding !== undefined;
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

// -- LinkedIn's audience: many spec rows, ONE `targeting` change ---------------------------------------------------------------------------------

/** The LinkedIn spec rows that are the audience (all write the one live key `targeting`), by row key: the facet LinkedIn knows it by, and which side. Mirrors api `AUDIENCE_FACETS` (`channel-settings/linkedin.ts`) and the starter's mapping (`plan-start/linkedin.ts`). */
const FACET_ROWS: Array<{ facet: string; row: string; exclude: boolean }> = [
  { facet: "employers", row: "company", exclude: true },
  { facet: "industries", row: "industries", exclude: true },
  { facet: "staffCountRanges", row: "company_size", exclude: true },
  { facet: "titles", row: "job_titles", exclude: true },
  { facet: "jobFunctions", row: "job_functions", exclude: true },
  { facet: "seniorities", row: "seniorities", exclude: true },
  { facet: "skills", row: "skills", exclude: true },
  { facet: "yearsOfExperienceRanges", row: "experience_years", exclude: true },
  { facet: "schools", row: "schools", exclude: true },
  { facet: "degrees", row: "degrees", exclude: true },
  { facet: "fieldsOfStudy", row: "fields_of_study", exclude: true },
  { facet: "interests", row: "interests", exclude: true },
  { facet: "memberGroups", row: "member_groups", exclude: true },
  { facet: "interfaceLocales", row: "profile_language", exclude: false },
  { facet: "ageRanges", row: "age_ranges", exclude: false },
  { facet: "genders", row: "genders", exclude: false },
];

/** Every LinkedIn audience row key. */
export const LINKEDIN_AUDIENCE_ROWS: ReadonlySet<string> = new Set([
  "locations_language", "match_all", "matched",
  ...FACET_ROWS.flatMap((f) => (f.exclude ? [f.row, `${f.row}_exclude`] : [f.row])),
]);

/** The `targeting` object LinkedIn's live edit takes (`LINKEDIN_EDIT.settings.targeting`). */
export interface LinkedInTargeting {
  include?: Record<string, string[]>;
  exclude?: Record<string, string[]>;
  matchAll?: string[];
  matchedInclude?: string[];
  matchedExclude?: string[];
}

const names = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x !== "") : []);

/** The one `targeting` value from every audience row's value, as the starter maps them. Undefined when no row has a value (an empty audience is not sent as an object). */
export function targetingFromRows(rows: Readonly<Record<string, unknown>>): LinkedInTargeting | undefined {
  const include: Record<string, string[]> = {};
  const exclude: Record<string, string[]> = {};
  for (const f of FACET_ROWS) {
    const inc = names(rows[f.row]);
    if (inc.length) include[f.facet] = inc;
    if (f.exclude) {
      const exc = names(rows[`${f.row}_exclude`]);
      if (exc.length) exclude[f.facet] = exc;
    }
  }
  const loc = rows.locations_language as { include?: Array<{ name?: string }>; exclude?: Array<{ name?: string }> } | undefined;
  const place = (l: Array<{ name?: string }> | undefined) => (l ?? []).map((e) => e.name).filter((n): n is string => typeof n === "string" && n !== "");
  if (place(loc?.include).length) include.locations = place(loc?.include);
  if (place(loc?.exclude).length) exclude.locations = place(loc?.exclude);
  const matched = rows.matched as { include?: string[]; exclude?: string[] } | undefined;
  const matchAll = names(rows.match_all);
  const out: LinkedInTargeting = {
    ...(Object.keys(include).length ? { include } : {}),
    ...(Object.keys(exclude).length ? { exclude } : {}),
    ...(matchAll.length ? { matchAll } : {}),
    ...(names(matched?.include).length ? { matchedInclude: names(matched?.include) } : {}),
    ...(names(matched?.exclude).length ? { matchedExclude: names(matched?.exclude) } : {}),
  };
  return Object.keys(out).length ? out : undefined;
}

/** The inverse: the row values a saved `targeting` object stands for (what the campaign holds after a saved change). */
export function rowsFromTargeting(t: unknown): Record<string, SettingValue> {
  const out: Record<string, SettingValue> = {};
  if (!t || typeof t !== "object") return out;
  const o = t as LinkedInTargeting;
  for (const f of FACET_ROWS) {
    const inc = names(o.include?.[f.facet]);
    if (inc.length) out[f.row] = inc;
    if (f.exclude) {
      const exc = names(o.exclude?.[f.facet]);
      if (exc.length) out[`${f.row}_exclude`] = exc;
    }
  }
  const entries = (l: string[]) => l.map((name) => ({ kind: "region" as const, key: name, name }));
  const li = names(o.include?.locations);
  const le = names(o.exclude?.locations);
  if (li.length || le.length) out.locations_language = { include: entries(li), exclude: entries(le) };
  if (names(o.matchAll).length) out.match_all = names(o.matchAll);
  if (names(o.matchedInclude).length || names(o.matchedExclude).length) out.matched = { include: names(o.matchedInclude), exclude: names(o.matchedExclude) };
  return out;
}

/**
 * The ONE `targeting` change for a LinkedIn campaign from the audience rows the person edited. The api replaces the whole audience, so the change carries every row: the
 * campaign's own (`base`: the last saved `targeting`, else the plan's values) with the edited ones laid over it. `from` is the base as `targeting`, or null when none is known.
 */
export function linkedinTargetingChange(base: Readonly<Record<string, unknown>>, edited: Readonly<Record<string, unknown>>): SettingChangeBody | undefined {
  if (Object.keys(edited).length === 0) return undefined;
  const merged = { ...base };
  for (const [k, v] of Object.entries(edited)) {
    if (v === undefined) delete merged[k];
    else merged[k] = v;
  }
  return { setting: "targeting", from: targetingFromRows(base) ?? null, to: targetingFromRows(merged) ?? {} };
}
