"use client";

import Link from "next/link";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { StatusPill } from "@/components/console/status-pill";
import { setupDoneCount, type HomeSetupStep } from "@/lib/home-overview";

/**
 * The one Setup card: "N of 5 done", a progress bar, and a row per step. A done step says Done; a step that is not done carries
 * its button. The page hides the card when setup is finished.
 */
export function SetupCard({ steps }: { steps: HomeSetupStep[] }) {
  const done = setupDoneCount(steps);
  return (
    <section data-slot="setup-card" className="flex flex-col gap-2.5 rounded-lg border bg-card px-4 py-3.5">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="font-display text-[0.9375rem] font-semibold">Setup</h2>
        <span className="ml-auto text-sm text-muted-foreground">
          {done} of {steps.length} done · this card goes when setup is finished
        </span>
      </div>
      <Progress value={(done / steps.length) * 100} aria-label={`Setup: ${done} of ${steps.length} steps done`} className="h-1.5 bg-muted" indicatorClassName="bg-brand" />
      <ul className="flex flex-col">
        {steps.map((s, i) => (
          <li key={s.key} className="flex flex-wrap items-center gap-2.5 border-t py-2 text-sm first:border-t-0">
            <span aria-hidden className="grid size-7 flex-none place-items-center rounded-md bg-muted text-micro font-semibold">
              {s.done === true ? <Check className="size-3.5" /> : i + 1}
            </span>
            <span className="flex min-w-44 flex-1 flex-col gap-px">
              <span className="font-semibold">{s.label}</span>
              <span className="text-micro text-muted-foreground">{s.detail}</span>
            </span>
            {s.done === true ? (
              <StatusPill tone="ok">Done</StatusPill>
            ) : (
              <Button asChild size="sm" variant="outline">
                <Link href={s.href}>{s.action}</Link>
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
