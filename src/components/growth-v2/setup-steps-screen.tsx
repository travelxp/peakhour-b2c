"use client";

import Link from "next/link";
import { Check, Circle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageShell } from "@/components/dashboard/page-shell";
import { LoadingState } from "@/components/console/page-states";
import { useGrowthSetup } from "@/hooks/use-growth-setup";
import { GROWTH_HOME } from "@/lib/growth-v2-nav";
import { stepsLeftWords, type SetupStep } from "@/lib/growth-setup";
import { PageHead } from "./page-head";

/** The checklist itself, with the steps handed in (so every state is a render test). `steps` undefined is still loading. */
export function SetupStepsView({ steps }: { steps: SetupStep[] | undefined }) {
  const left = steps ? steps.filter((s) => !s.done).length : undefined;
  return (
    <PageShell width="wide">
      <PageHead
        title="Get started"
        description={left === undefined ? "Checking what is set up." : left === 0 ? "Everything is set up. Growth is running on your plan." : `${stepsLeftWords(left)} before Growth runs properly.`}
        actions={
          <Button asChild variant="outline">
            <Link href={GROWTH_HOME}>Back to Growth</Link>
          </Button>
        }
      />
      {steps === undefined ? (
        <LoadingState shape="list" label="Loading your setup steps" />
      ) : (
        <ol className="flex flex-col divide-y rounded-lg border bg-card" data-testid="setup-steps">
          {steps.map((s) => (
            <li key={s.id} data-done={s.done ? "" : undefined} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
              {s.done ? <Check aria-hidden className="size-4 text-success" /> : <Circle aria-hidden className="size-4 text-muted-foreground" />}
              <span className="min-w-0 flex-1 font-medium">
                {s.label}
                <span className="sr-only">{s.done ? " (done)" : " (to do)"}</span>
              </span>
              {s.done ? (
                <span className="text-micro text-muted-foreground">Done</span>
              ) : (
                <Button asChild size="sm" variant="outline">
                  <Link href={s.href}>Do this</Link>
                </Button>
              )}
            </li>
          ))}
        </ol>
      )}
    </PageShell>
  );
}

/** Get started for a business that has a plan: what is left of setup. Without a plan Growth home shows the two ways in instead. */
export function SetupStepsScreen() {
  const { steps } = useGrowthSetup();
  return <SetupStepsView steps={steps} />;
}
