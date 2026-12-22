"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";

export interface ToolbarChip {
  key: string;
  label: string;
  count?: number | string;
}

/**
 * The ONE filters row (rule E7): status chips with counts, an optional search, and a "More filters" slot for everything else.
 * Controlled: `value` is the active chip key; keep it in the URL on the page. Example:
 * `<Toolbar chips={[{key:"needs",label:"Needs you",count:4}]} value={f} onChange={setF} search={{value:q,onChange:setQ}} />`
 */
export function Toolbar({ chips, value, onChange, search, moreFilters, className }: {
  chips: ToolbarChip[];
  value: string;
  onChange: (key: string) => void;
  search?: { value: string; onChange: (v: string) => void; placeholder?: string; maxLength?: number };
  /** Extra filters, shown in a popover behind "More filters". */
  moreFilters?: React.ReactNode;
  className?: string;
}) {
  return (
    <div role="toolbar" aria-label="Filters" data-slot="toolbar" className={cn("flex flex-wrap items-center gap-2", className)}>
      <div className="flex flex-wrap items-center gap-1.5">
        {chips.map((c) => (
          <button key={c.key} type="button" aria-pressed={value === c.key} onClick={() => onChange(c.key)} className={cn("whitespace-nowrap rounded-full border px-2.5 py-0.5 text-sm", value === c.key ? "border-primary bg-primary text-primary-foreground" : "bg-card")}>
            {c.label}
            {c.count !== undefined && <span className="ml-1 opacity-70">{c.count}</span>}
          </button>
        ))}
      </div>
      {search && (
        <input type="search" aria-label={search.placeholder ?? "Search"} placeholder={search.placeholder ?? "Search"} maxLength={search.maxLength} value={search.value} onChange={(e) => search.onChange(e.target.value)} className="min-w-44 flex-1 rounded-lg border bg-card px-2.5 py-1.5 text-sm" />
      )}
      {moreFilters ? (
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline" size="sm">More filters</Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-72">{moreFilters}</PopoverContent>
        </Popover>
      ) : null}
    </div>
  );
}
