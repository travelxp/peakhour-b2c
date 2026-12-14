import type { GoogleChannelType } from "@/lib/api/google-ads";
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
