import { fmtNum } from "./number-format";
import type { MetaTargetingItem, MetaTargetingKind } from "@/lib/api/meta-ads";
import type { LocationEntry } from "@/lib/channel-settings-spec";

/**
 * RG-M-08: the picker's results written as the values the save routes already take. The stored shape does not change:
 *   detailed targeting: one string `kind:id:name` (`interests:6003107902433:Yoga`, `behaviors:6002714895372:Frequent travellers`)
 *   a place:            `{ kind, key, name }`, the key being Meta's own (a numeric region or city key, a country code, `US:94025` for a postcode).
 */

/** The api's word for each detailed kind (`DETAILED_KINDS`): the picker's two. */
export const DETAILED_WORD: Record<Exclude<MetaTargetingKind, "location">, string> = { interest: "interests", behavior: "behaviors" };

const NAME_MAX = 100;
const DETAILED = /^([a-z_]+):(\d{1,20})(?::(.*))?$/;

export interface DetailedEntry { word: string; id: string; name: string }

/** `kind:id:name` to its parts; null for text that is not that shape (shown as it is). */
export function parseDetailed(raw: string): DetailedEntry | null {
  const m = DETAILED.exec(raw.trim());
  return m ? { word: m[1]!, id: m[2]!, name: (m[3] ?? "").trim() } : null;
}

/** The string the api's `detailed_targeting` list holds. A name longer than the row's limit is cut so the entry still fits. */
export function detailedString(kind: Exclude<MetaTargetingKind, "location">, item: Pick<MetaTargetingItem, "id" | "name">, maxLength = 140): string {
  const head = `${DETAILED_WORD[kind]}:${item.id}:`;
  const name = item.name.replace(/\s+/g, " ").trim().slice(0, Math.max(1, Math.min(NAME_MAX, maxLength - head.length)));
  return name ? `${head}${name}` : head.slice(0, -1);
}

/** What the chip shows: the name, or the raw text when it is not `kind:id:name`. */
export function detailedLabel(raw: string): string {
  const p = parseDetailed(raw);
  return p ? p.name || p.id : raw;
}

/** Two entries are the same targeting when kind and id match, whatever the name says. */
export const sameDetailed = (a: string, b: string): boolean => {
  const x = parseDetailed(a);
  const y = parseDetailed(b);
  return x && y ? x.word === y.word && x.id === y.id : a.trim() === b.trim();
};

/**
 * A Meta place as the locations editor's entry, in the form the api's `geoOf` takes: a country's key is its two-letter code, a region's and a city's is Meta's numeric key,
 * a postcode's is `CC:code` (Meta's key already is) with its country beside it. Null for a type the editor cannot hold.
 */
export function locationEntry(item: MetaTargetingItem): LocationEntry | null {
  const kind = item.type === "country" || item.type === "region" || item.type === "city" || item.type === "postcode" ? item.type : null;
  if (!kind) return null;
  const country = item.countryCode && /^[A-Z]{2}$/.test(item.countryCode) ? item.countryCode : /^([A-Z]{2}):/.exec(item.id)?.[1];
  // The saved name carries where the place is ("Springfield, Illinois, United States"), so two places of one name stay apart in the chips. Free text: the stored shape is the same (up to 200 characters).
  const where = [...(item.path ?? [])].reverse().filter((p) => p && p !== item.name);
  const name = [item.name, ...where].join(", ").slice(0, 200);
  return { kind, key: item.id, name, ...(kind === "postcode" && country ? { country } : {}) };
}

/** "1.2M to 3M people": Meta's range, in short form. Null when Meta gave none. */
export function audienceText(size: MetaTargetingItem["audienceSize"]): string | null {
  if (!size) return null;
  const f = { format: (n: number) => fmtNum(n, { notation: "compact", maximumFractionDigits: 1 }) };
  return `${f.format(size.lower)} to ${f.format(size.upper)} people`;
}
