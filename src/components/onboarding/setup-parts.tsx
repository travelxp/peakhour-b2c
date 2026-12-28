import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * The parts the four onboarding steps share, in the Console's look (owner, 2026-12-28: "Because they are part of B2C dashboard").
 * ★Each main screen fits a laptop without scrolling; keep the gaps as tight as they are here.
 */

/** The four steps, in order. Plain-English labels: we never expose backend nouns ("discovery", "taxonomy") to the merchant. */
export const SETUP_STEPS = [
  { path: "/onboarding/add-business", label: "Tell us about you" },
  { path: "/onboarding/about", label: "Confirm" },
  { path: "/onboarding/brand-kit", label: "Your brand" },
  { path: "/onboarding/launch", label: "We're on it" },
] as const;

/** Where the person is. A phone has no room for four names, so it says "Step 1 of 4" and the current one. */
export function SetupSteps({ pathname }: { pathname: string }) {
  const current = Math.max(0, SETUP_STEPS.findIndex((s) => pathname.startsWith(s.path)));
  return (
    <>
      <ol aria-label="The four steps" className="hidden items-center gap-1.5 text-[13px] sm:flex">
        {SETUP_STEPS.map((step, i) => {
          const done = i < current;
          const on = i === current;
          return (
            <li key={step.path} aria-current={on ? "step" : undefined} className={cn("flex items-center gap-1.5", on ? "font-semibold" : "text-muted-foreground")}>
              <span
                aria-hidden="true"
                className={cn(
                  "flex size-5 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                  done ? "bg-success-on-tint text-background" : on ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
                )}
              >
                {done ? <Check className="size-3" /> : i + 1}
              </span>
              {step.label}
              {done && <span className="sr-only"> (done)</span>}
              {i < SETUP_STEPS.length - 1 && <span aria-hidden="true" className="font-normal text-muted-foreground">›</span>}
            </li>
          );
        })}
      </ol>
      <p className="text-[13px] text-muted-foreground sm:hidden">
        Step {current + 1} of {SETUP_STEPS.length} · <b className="font-semibold">{SETUP_STEPS[current].label}</b>
      </p>
    </>
  );
}

/** The page's one h1, and the sentence under it. */
export function SetupHead({ title, children, note }: { title: string; children: ReactNode; note?: ReactNode }) {
  return (
    <div className="space-y-1 pt-1.5">
      <h1 className="font-display text-[25px] leading-[1.15] font-semibold tracking-tight sm:text-[28px]">{title}</h1>
      <p className="max-w-[60ch] text-[14.5px] text-muted-foreground">{children}</p>
      {note}
    </div>
  );
}

export function SetupCard({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("flex flex-col gap-3.5 rounded-xl border bg-card p-4 text-card-foreground sm:p-[18px]", className)}>{children}</div>;
}

/** The step's main button: 44px, so it is an easy tap on a phone. */
export const setupMainButton = "h-11 text-[14.5px] font-semibold";

/** A button that reads as a link inside a sentence. */
export const setupTextLink = "font-semibold text-foreground underline underline-offset-[3px]";

/** The spinner shown beside "Reading…" words. */
export function SetupSpinner({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn("size-4 shrink-0 animate-spin rounded-full border-2 border-current/25 border-t-current motion-reduce:animate-none", className)} />;
}

export function SetupAlert({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div role="alert" className={cn("rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive-on-tint", className)}>
      {children}
    </div>
  );
}
