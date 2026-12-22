import { cn } from "@/lib/utils";

export type StatusTone = "crit" | "high" | "med" | "ok" | "gold" | "info" | "lock" | "learn";

const TONES: Record<StatusTone, string> = {
  crit: "bg-destructive/12 text-destructive-on-tint",
  high: "bg-warning/12 text-warning-on-tint",
  med: "bg-muted text-muted-foreground",
  ok: "bg-success/12 text-success-on-tint",
  gold: "bg-brand-soft text-brand-ink",
  info: "bg-state-info/12 text-state-info-on-tint",
  lock: "bg-muted text-muted-foreground",
  learn: "bg-state-info/12 text-state-info-on-tint",
};

/** A word in a coloured pill. Colour is never the only signal: always pass the word as children. Example: `<StatusPill tone="ok">Published</StatusPill>` */
export function StatusPill({ tone = "med", className, children }: { tone?: StatusTone; className?: string; children: React.ReactNode }) {
  return (
    <span data-slot="status-pill" data-tone={tone} className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-micro font-semibold leading-normal", TONES[tone], className)}>
      {children}
    </span>
  );
}
