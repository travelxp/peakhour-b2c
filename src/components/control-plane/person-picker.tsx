"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Radio, RadioGroup } from "@ui-sdk/react/radio";
import { Popover, PopoverClose, PopoverContent, PopoverTitle, PopoverTrigger } from "@ui-sdk/react/popover";
import { Input } from "@/components/ui/input";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { WhatsAppPerson } from "@/lib/api/control-plane";
import { chipWhen, findPeople, personChips, personName } from "@/lib/whatsapp-people";

/** Extra fixed choices around the people (the Activity tab's "Everyone" and "Unknown numbers"). */
export interface PickerChoice {
  value: string;
  label: string;
}

const CHIP =
  "inline-flex cursor-pointer items-baseline gap-1.5 rounded-full border px-3 py-1 text-sm has-[[data-checked]]:border-primary has-[[data-checked]]:bg-primary has-[[data-checked]]:text-primary-foreground hover:bg-muted has-[[data-checked]]:hover:bg-primary";
const ITEM = "flex w-full cursor-pointer items-baseline justify-between gap-3 rounded-sm px-2 py-1.5 text-left text-sm hover:bg-muted focus-visible:bg-muted focus-visible:outline-none";

/**
 * "Chat with:" / "Person:" — the 4 most recent people as chips (name and last
 * time), then "N more" opening a searchable list, most recent first. Picking
 * from the list swaps that person into the chips for this visit.
 *
 * `value` is a person's `contactId`, or one of the fixed choices' values. Only
 * the people are pinned into the chips: a fixed choice keeps its own place.
 */
export function PersonPicker({
  label,
  people,
  value,
  onChange,
  nowMs,
  timeZone,
  before = [],
  after = [],
}: {
  label: string;
  people: readonly WhatsAppPerson[];
  value: string;
  onChange: (value: string) => void;
  nowMs: number;
  timeZone: string;
  before?: readonly PickerChoice[];
  after?: readonly PickerChoice[];
}) {
  const [pinned, setPinned] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const { chips, more } = personChips(people, pinned);
  const shown = findPeople(more, query);

  const chip = (key: string, v: string, text: string, when?: string | null) => (
    <label key={key} className={CHIP}>
      <Radio value={v} className="sr-only" />
      <span>{text}</span>
      {when && <span className="text-xs opacity-75">{when}</span>}
    </label>
  );

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-sm font-medium" id={`${label}-picker`}>
        {label}
      </span>
      <RadioGroup aria-labelledby={`${label}-picker`} value={value} onValueChange={(v) => v && onChange(v)} className="flex flex-wrap items-center gap-2">
        {before.map((c) => chip(c.value, c.value, c.label))}
        {chips.map((p) => chip(p.contactId, p.contactId, p.isSelf ? `${personName(p)} (you)` : personName(p), chipWhen(p.lastMessageAt, nowMs, timeZone)))}
        {after.map((c) => chip(c.value, c.value, c.label))}
      </RadioGroup>
      {more.length > 0 && (
        <Popover onOpenChange={(open) => !open && setQuery("")}>
          <PopoverTrigger className={cn(buttonVariants({ variant: "outline", size: "sm" }), "rounded-full")}>
            {more.length} more
            <ChevronDown className="size-3.5" aria-hidden />
          </PopoverTrigger>
          <PopoverContent className="z-50 w-72 rounded-md border bg-popover p-2 text-sm shadow-md">
            <PopoverTitle className="sr-only">Find a person</PopoverTitle>
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a person…" aria-label="Find a person" className="mb-2 h-8" />
            <ul className="max-h-64 overflow-y-auto">
              {shown.map((p) => (
                <li key={p.contactId}>
                  <PopoverClose
                    className={ITEM}
                    onClick={() => {
                      setPinned(p.contactId);
                      onChange(p.contactId);
                    }}
                  >
                    <span>{personName(p)}</span>
                    <span className="text-xs text-muted-foreground">{chipWhen(p.lastMessageAt, nowMs, timeZone) ?? "no messages"}</span>
                  </PopoverClose>
                </li>
              ))}
              {shown.length === 0 && <li className="px-2 py-1.5 text-muted-foreground">Nobody found</li>}
            </ul>
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}
