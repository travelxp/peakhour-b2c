import Link from "next/link";
import { Check, ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";

/** The small parts the campaign builder pages share. Page frame, header, tabs and states come from the console shared parts. */

export function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="mb-1 inline-flex items-center gap-0.5 text-sm text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">
      <ChevronLeft className="size-4" aria-hidden />
      {children}
    </Link>
  );
}

export type StepKey = "say" | "check" | "start";

const STEPS: Array<{ key: StepKey; label: string }> = [
  { key: "say", label: "Say what you want" },
  { key: "check", label: "Check the plan" },
  { key: "start", label: "Start it" },
];

/** The three steps. Steps before `current` show a tick, with a link when `hrefs` gives one. */
export function Steps({ current, hrefs, allDone }: { current: StepKey; hrefs?: Partial<Record<StepKey, string>>; allDone?: boolean }) {
  const at = STEPS.findIndex((s) => s.key === current);
  return (
    <ol aria-label="How it works" className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
      {STEPS.map((s, i) => {
        const done = allDone || i < at;
        const on = !done && i === at;
        const label = done && hrefs?.[s.key] ? <Link href={hrefs[s.key]!} className="underline-offset-2 hover:underline">{s.label}</Link> : s.label;
        return (
          <li key={s.key} aria-current={on ? "step" : undefined} className={cn("flex items-center gap-2", on ? "font-semibold text-foreground" : "text-muted-foreground")}>
            <span className={cn("grid size-5 place-items-center rounded-full text-micro font-semibold", done ? "bg-success/12 text-success-on-tint" : on ? "bg-primary text-primary-foreground" : "bg-muted")}>
              {done ? <Check className="size-3" aria-hidden /> : i + 1}
            </span>
            {label}
          </li>
        );
      })}
    </ol>
  );
}

/** A numbered plan card: the prototype's `.card` with `.ch` (number, h2, right slot). */
export function PlanCard({ id, num, title, right, children, className }: { id?: string; num?: number; title: string; right?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section id={id} className={cn("scroll-mt-20 rounded-lg border bg-card", className)}>
      <header className="flex items-center gap-2.5 px-4 py-3">
        {num !== undefined && <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full bg-muted text-micro font-semibold">{num}</span>}
        <h2 className="font-display text-base font-semibold">{num !== undefined && <span className="sr-only">Step {num}: </span>}{title}</h2>
        {right && <div className="ml-auto text-micro text-muted-foreground">{right}</div>}
      </header>
      <div className="divide-y border-t">{children}</div>
    </section>
  );
}

/** A row in a plan card: leading mark, bold line with a muted line under it, an action on the right. */
export function PlanRow({ lead, title, note, action, className }: { lead?: React.ReactNode; title?: React.ReactNode; note?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-start gap-3 px-4 py-3", className)}>
      {lead && <div className="mt-0.5 shrink-0">{lead}</div>}
      <div className="min-w-0 flex-1 space-y-0.5 text-sm">
        {title && <div className="font-medium">{title}</div>}
        {note && <div className="text-muted-foreground">{note}</div>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
