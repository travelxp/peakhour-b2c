"use client";

import { useQueryClient } from "@tanstack/react-query";
import { REQUESTS_KEY, SUGGESTIONS_KEY } from "@/hooks/use-kb-lists";
import { INSIGHTS_KEY } from "@/lib/nav-queries";

export const ENTRIES_KEY = "kb-entries";
export const FINDINGS_KEY = "kb-findings";

// ★ITS OWN FILE SO THE COMMERCE HOME STAYS LIGHT (2026-12-23): `use-commerce-console` needs only this, and importing it from `use-knowledge-base` pulled the whole
// knowledge-base layer (policies, benchmarks, publications, `knowledge-phase3`) into /dashboard/commerce's first load: +10% over its bundle baseline.
/** Everything a knowledge change makes stale: entries, requests, suggestions, findings, Insights and the Shopper assistant's Left to confirm list. Every knowledge mutation (and the chat ones) refreshes this. */
export function useRefreshKnowledge() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: [ENTRIES_KEY] });
    void qc.invalidateQueries({ queryKey: [REQUESTS_KEY] });
    // an edit changes what the policy check says; an approval or a dismissal changes what is still suggested
    void qc.invalidateQueries({ queryKey: [SUGGESTIONS_KEY] });
    void qc.invalidateQueries({ queryKey: [FINDINGS_KEY] });
    // an answered question changes what Insights says is still open
    void qc.invalidateQueries({ queryKey: [INSIGHTS_KEY] });
    // the Shopper assistant's "Left to confirm" list is made of the chats behind these requests
    void qc.invalidateQueries({ queryKey: ["commerce-console", "left-to-confirm"] });
  };
}
