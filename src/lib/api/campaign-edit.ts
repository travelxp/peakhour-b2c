import { api, ApiError } from "@/lib/api";
import type { SettingChangeBody } from "@/lib/campaign-edit";
import { STATUS_SETTINGS, statusWord } from "@/lib/campaign-page-words";
import type { SettingsChannelKey } from "@/lib/channel-settings-spec";

/**
 * The campaign edit page's one write and its change log (CA-10..CA-15). The api calls the channel's own route for every setting, so a refusal
 * from the channel (a monthly limit, ads paused, an account not enabled) comes back as the channel's own sentence in `message`; this file only
 * types the answers.
 *
 * ★A save is ONE request for the whole batch. `dryRun` writes nothing and answers the relearning warning for the review step.
 */

const BASE = "/v1/growth/campaign-edit";
const path = (channel: SettingsChannelKey, id: string, rest: string) => `${BASE}/${encodeURIComponent(channel)}/${encodeURIComponent(id)}${rest}`;

export interface RelearnAnswer {
  will: boolean;
  reasons: string[];
}
export interface EditSaved {
  /** Absent on a dry run. */
  changeId?: string;
  applied: string[];
  relearn: RelearnAnswer;
  dryRun: boolean;
}
export interface SaveInput {
  changes: SettingChangeBody[];
  /** Meta: the ad set that holds dates and audience. */
  adSetId?: string;
  /** The currency the budgets are typed in. */
  currency?: string;
  dryRun?: boolean;
}

export interface ChangeEntryValue {
  setting: string;
  label: string;
  from?: unknown;
  to?: unknown;
  /** An action whose outcome the channel never confirmed: it may or may not have gone through. */
  unconfirmed?: boolean;
  /** An action row: the ad, campaign or keyword it was about (its name when the api knew it). */
  subject?: { kind: "ad" | "ad_set" | "line_item" | "campaign" | "keyword"; id: string; name?: string };
}
/** The Changes list the api sent: the newest entries, and whether older changes exist than it sent. */
/** What POST .../sync answers: how the check went. */
export interface NativeSyncResult { outcome: "not_supported" | "busy" | "baseline" | "unchanged" | "changed" | "unreadable"; reason?: string; settings?: string[] }

export interface ChangeList { entries: ChangeEntry[]; more: boolean }

export interface ChangeEntry {
  id: string;
  /** A person's edit, or one the engine made on its own. */
  /** `channel`: made in the channel's own ads manager and found by the sync; it has no undo. */
  source: "person" | "agent" | "channel";
  /** "action": a one-off the person did on the page (a keyword paused, an ad turned on): who and when, never undoable. */
  kind: "edit" | "undo" | "action";
  at: string;
  /** The signed-in person made it. */
  mine?: boolean;
  changes: ChangeEntryValue[];
  /** The ad set the change was made on, when it was one (Instagram and Facebook). */
  adSetId?: string;
  relearn: boolean;
  /** Some settings landed before the channel refused a later one. */
  partial: boolean;
  undone: boolean;
  /** Only the newest open edit of a person, inside its 24 hours. */
  undoable: boolean;
  undoExpiresAt?: string;
}

export const campaignEditApi = {
  /** The setting keys a running campaign of this channel lets Peakhour write today (from the api, so a channel lane that adds one lights it up here). */
  writable: (channel: SettingsChannelKey) => api.get<{ channel: string; settings: string[]; editable: boolean }>(`${BASE}/${encodeURIComponent(channel)}/settings`),
  save: (channel: SettingsChannelKey, id: string, input: SaveInput) => api.post<EditSaved>(path(channel, id, "/edit"), input),
  /** The newest changes; `more` is true when older ones exist than the api sends (so the tab says "50+" only then, from the api's own limit). */
  changes: (channel: SettingsChannelKey, id: string): Promise<ChangeList> => api.get<{ changes: ChangeEntry[]; more?: boolean }>(path(channel, id, "/changes")).then((r): ChangeList => ({ entries: r.changes ?? [], more: r.more === true })),
  /**
   * Check the channel's own manager for changes made there (the api reads the campaign, bounded to 8 s, and logs what moved). The page asks for it in the background when it opens; the changes list itself
   * never waits on it. The answer says whether the check worked: "unreadable" is shown as "Couldn't check ... for changes", never as "no changes".
   */
  sync: (channel: SettingsChannelKey, id: string, account?: string) => api.post<NativeSyncResult>(path(channel, id, "/sync"), account ? { account } : {}),
  undo: (channel: SettingsChannelKey, id: string, changeId: string) => api.post<EditSaved>(path(channel, id, `/changes/${encodeURIComponent(changeId)}/undo`), {}),
};

/** The sentence to show for a refused save or undo, and whether part of a batch landed before the refusal. */
export function refusalOf(err: unknown, fallback: string): { message: string; partial: boolean; code?: string; setting?: string } {
  if (err instanceof ApiError) {
    const applied = (err.details as { applied?: unknown } | undefined)?.applied;
    const partial = Array.isArray(applied) && applied.length > 0;
    const setting = (err.details as { setting?: unknown } | undefined)?.setting;
    return { message: partial ? `${err.message} Some changes were saved first; they are in Changes.` : err.message, partial, code: err.code, ...(typeof setting === "string" ? { setting } : {}) };
  }
  return { message: fallback, partial: false };
}

/** "You" for the signed-in person's own edit, "A teammate" for another's, "Peakhour" for the engine's. */
export function whoOf(e: Pick<ChangeEntry, "source" | "mine">, manager?: string): string {
  if (e.source === "channel") return manager ?? "The channel";
  return e.source === "agent" ? "Peakhour" : e.mine ? "You" : "A teammate";
}

/** A change's value in words. `format` words a number as money. */
export function valueText(setting: string, v: unknown, format: (n: number) => string): string {
  if (STATUS_SETTINGS.has(setting) && typeof v === "string" && v) return statusWord(v) ?? v;
  if (v === undefined || v === null || v === "") return setting === "endDate" ? "Runs until stopped" : "Not set";
  if (typeof v === "number") return setting === "dailyBudget" ? `${format(v)} a day` : setting === "lifetimeBudget" ? `${format(v)} in all` : String(v);
  if (typeof v === "boolean") return v ? "On" : "Off";
  if (setting === "network" && Array.isArray(v)) {
    const word: Record<string, string> = { search: "Google Search", search_partners: "Search partners", display: "Display" };
    const extra = v.filter((x) => x !== "search").map((x) => word[String(x)] ?? String(x));
    return extra.length ? extra.join(", ") : "Google Search only";
  }
  if (Array.isArray(v)) return v.join(", ");
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    if (setting === "bidding" && typeof o.mode === "string") return `${LINKEDIN_BIDDING_WORDS[o.mode] ?? o.mode}${typeof o.amount === "number" ? `, ${format(o.amount)}` : ""}`;
    if (setting === "targeting") {
      const n = (m: unknown) => (m && typeof m === "object" ? Object.values(m as Record<string, unknown[]>).reduce((t, l) => t + (Array.isArray(l) ? l.length : 0), 0) : 0);
      const inc = n(o.include);
      const exc = n(o.exclude);
      return inc + exc === 0 ? "Not set" : `${inc} included, ${exc} left out`;
    }
    if (setting === "bidding") return `${BIDDING_WORDS[String(o.strategy)] ?? String(o.strategy)}${typeof o.target === "number" ? `, target ${o.target}` : ""}`;
    return JSON.stringify(v);
  }
  return String(v);
}

export const LINKEDIN_BIDDING_WORDS: Record<string, string> = { MAXIMUM_DELIVERY: "Maximum delivery", COST_CAP: "Cost cap", TARGET_COST: "Target cost", MANUAL: "Manual bid" };

export const BIDDING_WORDS: Record<string, string> = {
  MAXIMIZE_CONVERSIONS: "Get the most conversions",
  TARGET_CPA: "Target cost per action",
  TARGET_ROAS: "Target return on ad spend",
};
