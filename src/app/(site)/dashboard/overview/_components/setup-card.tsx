"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import type { HomeSetupWire } from "@/lib/api/do-next";
import { SETUP_COPY, SETUP_SHOWN, outstandingSteps } from "@/lib/home-v2";

/** The step's number: its place among the steps that fit this business. */
const position = (setup: HomeSetupWire, key: HomeSetupWire["steps"][number]["key"]): number => setup.steps.filter((s) => s.relevant).findIndex((s) => s.key === key) + 1;

/**
 * Setup: "N of M done", a bar, and the steps still to do (three, then Show more). It moves by itself (the page decides top or bottom) and is gone
 * when the steps that fit this business are done. A business without a store never sees the store step.
 */
export function SetupCard({ setup }: { setup: HomeSetupWire }) {
  const [all, setAll] = React.useState(false);
  const left = outstandingSteps(setup);
  const shown = all ? left : left.slice(0, SETUP_SHOWN);
  const hidden = left.length - shown.length;
  const done = setup.doneCount;
  const total = setup.relevantCount;
  return (
    <section data-slot="setup-card" aria-label="Setup" className="flex flex-col gap-2.5 rounded-lg border bg-card px-4 py-3.5">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="font-display text-[0.9375rem] font-semibold">Setup</h2>
        <span className="ml-auto text-sm text-muted-foreground">
          {done} of {total} done
        </span>
      </div>
      {done > 0 ? <Progress value={(done / total) * 100} aria-label={`Setup: ${done} of ${total} steps done`} className="h-1.5 bg-muted" indicatorClassName="bg-brand" /> : null}
      <ul className="flex flex-col">
        {shown.map((s, i) => {
          const c = SETUP_COPY[s.key];
          return (
            <li key={s.key} className="flex flex-wrap items-center gap-2.5 border-t py-2.5 text-sm first:border-t-0">
              <span aria-hidden className="grid size-[30px] flex-none place-items-center rounded-lg bg-muted text-micro font-semibold">
                {position(setup, s.key)}
              </span>
              <span className="flex min-w-44 flex-1 flex-col gap-px">
                <span className="font-semibold">{c.title}</span>
                <span className="text-micro text-muted-foreground">{c.text}</span>
              </span>
              <Button asChild size="sm" variant={i === 0 ? "default" : "outline"}>
                <Link href={c.href} aria-label={`${c.button}: ${c.title}`}>
                  {c.button}
                </Link>
              </Button>
            </li>
          );
        })}
      </ul>
      {hidden > 0 || (all && left.length > SETUP_SHOWN) ? (
        <Button type="button" size="sm" variant="outline" className="self-start" aria-expanded={all} onClick={() => setAll((v) => !v)}>
          {all ? "Show fewer" : `Show ${hidden} more`}
        </Button>
      ) : null}
    </section>
  );
}
