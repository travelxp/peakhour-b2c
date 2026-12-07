"use client";

import * as React from "react";
import type { PlanDraftBasis } from "@/lib/api/campaign-plan";

/**
 * How a draft was worked out (phase 4, G7): the sentence on the budget split, the sentence on the budget, what could not be read, and the one fact a tapped suggestion came from. The api returns it with
 * the draft; the plan has no field for it, so it is kept for the tab (session storage) and shown on the plan page once, where the person can close it. A plan the weekly schedule wrote has none:
 * its notes carry the figures, and the page then says only that Peakhour drafted it.
 */
const KEY = (id: string) => `plan-basis:${id}`;

export interface StoredBasis extends PlanDraftBasis {
  fact?: string;
}

export function storeDraftBasis(planId: string, basis: PlanDraftBasis, fact?: string): void {
  try {
    sessionStorage.setItem(KEY(planId), JSON.stringify({ ...basis, ...(fact ? { fact } : {}) } satisfies StoredBasis));
  } catch {
    // storage may be full or blocked: the notes on each app still carry the figures
  }
}

export function readDraftBasis(planId: string): StoredBasis | null {
  try {
    const raw = sessionStorage.getItem(KEY(planId));
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<StoredBasis>;
    return typeof v.split === "string" && typeof v.budget === "string" && Array.isArray(v.gaps) ? { split: v.split, budget: v.budget, gaps: v.gaps.filter((g): g is string => typeof g === "string"), ...(typeof v.fact === "string" ? { fact: v.fact } : {}) } : null;
  } catch {
    return null;
  }
}

export function clearDraftBasis(planId: string): void {
  try {
    sessionStorage.removeItem(KEY(planId));
  } catch {
    // nothing to clear
  }
}

/** The card. Renders nothing without a stored basis. `drafted` marks a plan Peakhour drafted for the week. */
export function DraftBasisCard({ planId, draftedByPeakhour }: { planId: string; draftedByPeakhour: boolean }) {
  const [basis, setBasis] = React.useState<StoredBasis | null>(null);
  React.useEffect(() => setBasis(readDraftBasis(planId)), [planId]);
  if (!basis && !draftedByPeakhour) return null;
  return (
    <section aria-label="How this draft was worked out" className="space-y-1 rounded-lg border bg-card p-3 text-sm">
      <div className="flex items-start gap-2">
        <b className="flex-1">{draftedByPeakhour && !basis ? "Peakhour drafted this plan from your store's data" : "How this draft was worked out"}</b>
        {basis && <button type="button" className="text-micro underline" onClick={() => { clearDraftBasis(planId); setBasis(null); }}>Close</button>}
      </div>
      {basis?.fact && <p className="text-muted-foreground">{basis.fact}</p>}
      {basis?.split && <p className="text-muted-foreground">{basis.split}</p>}
      {basis?.budget && <p className="text-muted-foreground">{basis.budget}</p>}
      {basis?.gaps.map((g) => <p key={g} className="text-muted-foreground">Not read: {g}</p>)}
      {draftedByPeakhour && !basis && <p className="text-muted-foreground">Each app&rsquo;s note below says the figure it is based on. Nothing spends until you start it.</p>}
    </section>
  );
}
