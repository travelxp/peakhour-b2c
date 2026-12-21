"use client";

import { Button } from "@/components/ui/button";
import type { BrokenCard } from "../lib/source-view";
import type { TrustedSource } from "../types";
import { BrokenRow } from "./broken-row";
import { SuggestionRow } from "./suggestion-row";

/** At most this many suggestions sit in Needs you; the rest are under Suggested. Broken sources are never cut. */
export const NEEDS_YOU_SUGGESTIONS = 3;

/**
 * Needs you: the source that stopped, with its fix on the button, then suggestions to say yes or no to. Nothing here when nothing needs the person.
 */
export function NeedsYouCard({ broken, suggested, canChange, focusId, onSeeSuggested }: { broken: BrokenCard[]; suggested: TrustedSource[]; canChange: boolean; focusId: string | null; onSeeSuggested: () => void }) {
  const shown = suggested.slice(0, NEEDS_YOU_SUGGESTIONS);
  const more = suggested.length - shown.length;
  const count = broken.length + suggested.length;
  if (count === 0) return null;
  return (
    <section aria-labelledby="needs-you-title" className="overflow-hidden rounded-lg border bg-card">
      <div className="flex items-center justify-between gap-2 border-b px-4 py-2.5">
        <h2 id="needs-you-title" className="font-display text-base font-semibold">Needs you</h2>
        <span className="text-sm text-muted-foreground">{count}</span>
      </div>
      {broken.map((b) => (
        <BrokenRow key={b.source._id} card={b} canChange={canChange} highlighted={focusId === b.source._id} />
      ))}
      {shown.map((s) => (
        <SuggestionRow key={s._id} source={s} canChange={canChange} highlighted={focusId === s._id} idPrefix="needs" />
      ))}
      {more > 0 ? (
        <div className="border-t px-4 py-2">
          <Button size="sm" variant="ghost" onClick={onSeeSuggested}>
            {more} more under Suggested
          </Button>
        </div>
      ) : null}
    </section>
  );
}
