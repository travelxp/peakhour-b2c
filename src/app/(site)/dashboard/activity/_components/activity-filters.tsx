"use client";

import { cn } from "@/lib/utils";

export interface FilterChip<K extends string> {
  key: K;
  label: string;
}

/** Chip counts: a number per chip key (absent: the chip shows none). */
export type ChipCountMap = Readonly<Record<string, string | undefined>>;

/** One group of filter chips (Pillar, Status, Done by): a named group of toggle buttons, so a screen reader hears which filter it is. */
export function ChipGroup<K extends string>({ label, chips, value, onChange, counts }: { label: string; chips: ReadonlyArray<FilterChip<K>>; value: K; onChange: (key: K) => void; counts?: ChipCountMap }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-1.5">
      <span className="text-micro font-semibold uppercase tracking-wide text-muted-foreground">{label}</span>
      {chips.map((c) => (
        <button
          key={c.key}
          type="button"
          aria-pressed={value === c.key}
          onClick={() => onChange(c.key)}
          className={cn("whitespace-nowrap rounded-full border px-2.5 py-0.5 text-sm focus-visible:outline-2 focus-visible:outline-ring", value === c.key ? "border-primary bg-primary text-primary-foreground" : "bg-card")}
        >
          {c.label}
          {counts?.[c.key] !== undefined ? <em className="ml-1 text-micro not-italic opacity-70">{counts[c.key]}</em> : null}
        </button>
      ))}
    </div>
  );
}
