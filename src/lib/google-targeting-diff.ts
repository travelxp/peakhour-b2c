import type { GoogleChannelType, GoogleTargetingInput } from "@/lib/api/google-ads";
import {
  googleLocationLabel,
  googleMatchTypeLabel,
  googleRadiusLabel,
  isSearch,
  keywordKey,
  radiusKey,
  type DraftKeyword,
  type TargetingDraft,
} from "@/lib/google-targeting-view";

/**
 * What a held Google targeting edit changes, as the lines "Review and save" shows: one line per added or taken-out place, radius, language, keyword and negative keyword.
 * Order inside a list does not matter, so a list that holds the same members is no change. An empty result means nothing to save.
 */
export function targetingChangeLines(base: TargetingDraft, draft: TargetingDraft, channelType: GoogleChannelType | undefined): string[] {
  const lines: string[] = [];
  const diff = <T,>(was: readonly T[], now: readonly T[], key: (x: T) => string, label: (x: T) => string, noun: string) => {
    const had = new Set(was.map(key));
    const has = new Set(now.map(key));
    for (const x of now) if (!had.has(key(x))) lines.push(`Add ${noun}: ${label(x)}`);
    for (const x of was) if (!has.has(key(x))) lines.push(`Take out ${noun}: ${label(x)}`);
  };
  diff(base.locations, draft.locations, (l) => l.geoTargetConstant, googleLocationLabel, "location");
  diff(base.radii, draft.radii, radiusKey, googleRadiusLabel, "radius");
  diff(base.languages, draft.languages, (l) => l.languageConstant, (l) => l.name ?? l.languageConstant, "language");
  if (isSearch(channelType)) {
    const kw = (k: DraftKeyword) => `${k.text} (${googleMatchTypeLabel(k.matchType)})`;
    diff(base.keywords, draft.keywords, keywordKey, kw, "keyword");
    diff(base.negativeKeywords, draft.negativeKeywords, keywordKey, kw, "negative keyword");
  }
  return lines;
}

/** A logged targeting value (what the batched save sent: ids, with `labels` for the names) as the step's working copy, so two of them can be told apart in words. */
export function draftFromInput(t: GoogleTargetingInput | null | undefined): TargetingDraft {
  const labels = t?.labels ?? {};
  const kw = (l: GoogleTargetingInput["keywords"]): DraftKeyword[] => (l ?? []).map((k) => ({ text: k.text, matchType: k.matchType }));
  return {
    locations: (t?.locations ?? []).map((id) => ({ geoTargetConstant: id, ...(labels[id] ? { name: labels[id] } : {}) })),
    radii: (t?.radii ?? []).map((r) => ({ ...(r.geoPoint ? { geoPoint: r.geoPoint } : {}), ...(r.address ? { address: r.address } : {}), radius: r.radius, radiusUnits: r.radiusUnits })),
    languages: (t?.languages ?? []).map((id) => ({ languageConstant: id, ...(labels[id] ? { name: labels[id] } : {}) })),
    keywords: kw(t?.keywords),
    negativeKeywords: kw(t?.negativeKeywords),
  };
}

/**
 * A logged targeting change in words, for the Changes tab: the lines from `from` to `to` (or from `to` back to `from` when `undone` reads it as an undo), and whether a keyword
 * was taken out (an undo then adds it back as a new keyword).
 */
export function targetingEntryWords(from: unknown, to: unknown): { lines: string[]; takesOutKeyword: boolean; addedKeyword: boolean } {
  const f = from as GoogleTargetingInput | undefined;
  const t = to as GoogleTargetingInput | undefined;
  const search = f?.keywords !== undefined || t?.keywords !== undefined;
  const lines = targetingChangeLines(draftFromInput(f), draftFromInput(t), search ? "SEARCH" : "PERFORMANCE_MAX");
  return { lines, takesOutKeyword: lines.some((l) => /^Take out (negative )?keyword:/.test(l)), addedKeyword: lines.some((l) => /^Add (negative )?keyword:/.test(l)) };
}
