"use client";

import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { STEPS, stepIndex, type Step } from "../_lib/idea-view";

/** "How far along this is": five steps, the finished ones ticked, the current one marked. Each one opens its step below. */
export function IdeaSteps({ status, onOpen }: { status: string; onOpen: (step: Step) => void }) {
  const at = stepIndex(status);
  return (
    <ol aria-label="How far along this is" className="flex flex-wrap items-center gap-x-1 gap-y-2">
      {STEPS.map((s, i) => {
        const done = i < at;
        const here = i === at;
        // a step past the next one has nothing to show yet
        const reachable = i <= at + 1;
        return (
          <li key={s.key} className="flex items-center gap-1" aria-current={here ? "step" : undefined}>
            <button
              type="button"
              disabled={!reachable}
              onClick={() => onOpen(s.key)}
              className={cn("inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm", here ? "border-primary font-semibold" : done ? "text-muted-foreground" : "text-muted-foreground/70", reachable ? "hover:bg-accent" : "cursor-default")}
            >
              <b aria-hidden className={cn("inline-flex size-5 items-center justify-center rounded-full text-xs", done ? "bg-success/15 text-success-on-tint" : here ? "bg-primary text-primary-foreground" : "bg-muted")}>{done ? <Check className="size-3" /> : s.n}</b>
              <span className="sr-only">Step {s.n}: </span>{s.label}{done ? <span className="sr-only"> (done)</span> : null}
            </button>
            {i < STEPS.length - 1 ? <span aria-hidden className="h-px w-3 bg-border" /> : null}
          </li>
        );
      })}
    </ol>
  );
}

/** One step: a line when closed, its panel when open. The panel is mounted only while open, so a step nobody opens costs nothing. */
export function StepSection({ id, n, title, open, here, onToggle, children }: { id: string; n: number; title: string; open: boolean; here: boolean; onToggle: (open: boolean) => void; children: React.ReactNode }) {
  return (
    <details id={id} open={open} onToggle={(e) => onToggle(e.currentTarget.open)} className="scroll-mt-20 rounded-lg border bg-card">
      <summary className="flex cursor-pointer items-center gap-2 px-4 py-3 text-sm font-medium">
        {n > 0 ? `Step ${n} · ${title}` : title}
        {here ? <span className="ml-auto text-xs font-normal text-muted-foreground">You are here</span> : null}
      </summary>
      {open ? <div className="px-4 pb-4">{children}</div> : null}
    </details>
  );
}
