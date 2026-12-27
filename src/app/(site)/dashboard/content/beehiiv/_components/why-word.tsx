"use client";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/**
 * A word on a row that shows why Peakhour chose it when pressed (About, Tone, Stays useful). A button, so a keyboard reaches it; it never opens the row.
 * With no reason on record the word is plain text (nothing to open).
 */
export function WhyWord({ children, why, name }: { children: React.ReactNode; why?: string | null; name: string }) {
  if (!why) return <span>{children}</span>;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Why: ${name}`}
          className="rounded-sm underline decoration-dotted underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {children}
        </button>
      </PopoverTrigger>
      <PopoverContent className="max-w-xs text-sm" onClick={(e) => e.stopPropagation()}>
        <p>{why}</p>
      </PopoverContent>
    </Popover>
  );
}
