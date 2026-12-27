"use client";

import { cn } from "@/lib/utils";

/**
 * A short row of choices of which exactly one is on (the Console's chips). Native buttons with aria-pressed inside a labelled group: no custom widget roles.
 * Example: `<Segmented label="How often to read it" value={f} onChange={setF} options={[{ value: "daily", label: "Every day" }]} />`
 */
export function Segmented<T extends string>({ label, value, onChange, options, disabled, className }: { label: string; value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; disabled?: boolean; className?: string }) {
  return (
    <div role="group" aria-label={label} className={cn("flex flex-wrap gap-1.5", className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          disabled={disabled}
          onClick={() => onChange(o.value)}
          className={cn("whitespace-nowrap rounded-full border px-2.5 py-0.5 text-sm disabled:opacity-50", value === o.value ? "border-primary bg-primary text-primary-foreground" : "bg-card")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
