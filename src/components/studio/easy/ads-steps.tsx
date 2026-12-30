"use client";

import { ADS_COPY as A } from "@/lib/studio-easy-copy";

const STEPS = ["pick", "edit", "post"] as const;

/** A screen reached by a step is read from its heading. Given only then: a page just opened does not take the focus. */
export const focusHead = (el: HTMLElement | null) => el?.focus({ preventScroll: true });

/** Pick, Edit, Post (owner approved 2026-12-30). On those three screens only. */
export function AdsSteps({ at }: { at: (typeof STEPS)[number] }) {
  const now = STEPS.indexOf(at);
  return (
    <ol className="flex gap-2" aria-label={A.stepsLabel} data-slot="studio-ads-steps">
      {A.steps.map(([name, line], i) => (
        <li
          key={name}
          aria-current={i === now ? "step" : undefined}
          className={`min-w-0 flex-1 border-t-[3px] pt-1.5 text-[13px] ${i === now ? "border-foreground text-foreground" : i < now ? "border-muted-foreground text-muted-foreground" : "text-muted-foreground"}`}
        >
          <b className="block text-sm font-semibold">{name}</b>
          <span className="hidden md:block">{line}</span>
        </li>
      ))}
    </ol>
  );
}
