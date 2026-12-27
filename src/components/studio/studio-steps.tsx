import { Check } from "lucide-react";
import { STUDIO_COPY } from "@/lib/studio-copy";
import { cn } from "@/lib/utils";

const S = STUDIO_COPY.steps;

export type StudioStep = 1 | 2 | 3 | 4;

/**
 * The four steps of Studio as one compact strip: Choose what to make, Describe it and make previews, Heart the ones you like, Make the final.
 * The earlier steps are ticked, the current one is marked for screen readers (aria-current="step"), `allDone` ticks all four (a creative that has
 * its final). `labels` replaces the four names (the creative page names them Brief, Previews, Final, Post and adds a count to each). `words`: a words post has no final, so three steps (the third is choosing the option). It only says where the merchant is; nothing in it is pressed.
 */
export function StudioSteps({ current, allDone = false, words = false, labels }: { current: StudioStep; allDone?: boolean; words?: boolean; labels?: readonly string[] }) {
  return (
    <ol aria-label={S.label} data-slot="studio-steps" className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
      {(labels ?? (words ? S.wordsItems : S.items)).map((label, i) => {
        const n = i + 1;
        const done = allDone || n < current;
        const isCurrent = !allDone && n === current;
        return (
          <li key={label} aria-current={isCurrent ? "step" : undefined} data-state={done ? "done" : isCurrent ? "current" : "next"} className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className={cn(
                "flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-medium",
                done ? "border-primary bg-primary text-primary-foreground" : isCurrent ? "border-foreground bg-foreground text-background" : "text-muted-foreground",
              )}
            >
              {done ? <Check className="size-3.5" /> : n}
            </span>
            <span className={cn(isCurrent ? "font-medium" : "text-muted-foreground")}>
              {label}
              {done && <span className="sr-only"> ({S.done})</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
