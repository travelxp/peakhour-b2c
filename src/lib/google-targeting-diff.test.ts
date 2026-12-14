import { describe, expect, it } from "vitest";
import { targetingChangeLines } from "./google-targeting-diff";
import type { TargetingDraft } from "./google-targeting-view";

const base: TargetingDraft = {
  locations: [{ geoTargetConstant: "geoTargetConstants/1", name: "Spain" }],
  radii: [],
  languages: [{ languageConstant: "languageConstants/1000", name: "English" }],
  keywords: [{ text: "linen shirts", matchType: "PHRASE", resourceName: "x" }],
  negativeKeywords: [],
};

describe("targetingChangeLines", () => {
  it("is empty for the same members in any order", () => {
    expect(targetingChangeLines(base, { ...base, keywords: [...base.keywords] }, "SEARCH")).toEqual([]);
  });
  it("names what is added and what is taken out", () => {
    const next: TargetingDraft = {
      ...base,
      locations: [{ geoTargetConstant: "geoTargetConstants/2", name: "France" }],
      keywords: [...base.keywords, { text: "linen dress", matchType: "EXACT" }],
      negativeKeywords: [{ text: "free", matchType: "BROAD" }],
    };
    expect(targetingChangeLines(base, next, "SEARCH")).toEqual([
      "Add location: France",
      "Take out location: Spain",
      "Add keyword: linen dress (Exact)",
      "Add negative keyword: free (Broad)",
    ]);
  });
  it("treats the same words at another match type as a different keyword", () => {
    const next = { ...base, keywords: [{ text: "linen shirts", matchType: "EXACT" as const }] };
    expect(targetingChangeLines(base, next, "SEARCH")).toEqual(["Add keyword: linen shirts (Exact)", "Take out keyword: linen shirts (Phrase)"]);
  });
  it("ignores keywords on a type that has none", () => {
    expect(targetingChangeLines(base, { ...base, keywords: [] }, "PERFORMANCE_MAX")).toEqual([]);
  });
});

import { targetingEntryWords } from "./google-targeting-diff";
describe("targetingEntryWords", () => {
  const from = { locations: ["geoTargetConstants/1"], radii: [], languages: [], keywords: [{ text: "a b", matchType: "PHRASE" as const }], negativeKeywords: [], labels: { "geoTargetConstants/1": "Spain" } };
  it("words a logged change, with names from labels, and flags a keyword taken out", () => {
    const to = { ...from, keywords: [], locations: ["geoTargetConstants/2"], labels: { "geoTargetConstants/2": "France" } };
    expect(targetingEntryWords(from, to)).toEqual({ lines: ["Add location: France", "Take out location: Spain", "Take out keyword: a b (Phrase)"], takesOutKeyword: true, addedKeyword: false });
  });
  it("no keyword taken out when only places change", () => {
    expect(targetingEntryWords(from, { ...from, locations: [] }).takesOutKeyword).toBe(false);
  });
});
