"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Popover, PopoverClose, PopoverContent, PopoverTitle, PopoverTrigger } from "@ui-sdk/react/popover";
import { Input } from "@/components/ui/input";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { WhatsAppPerson } from "@/lib/api/control-plane";
import { chipWhen, findPeople, personName } from "@/lib/whatsapp-people";

const ITEM = "flex w-full cursor-pointer items-baseline justify-between gap-3 rounded-sm px-2 py-1.5 text-left text-sm hover:bg-muted focus-visible:bg-muted focus-visible:outline-none";

/** The "N more" menu of the person picker: a searchable list, most recent first. Loaded on demand. */
export default function PersonMoreMenu({
  more,
  nowMs,
  timeZone,
  onPick,
}: {
  more: readonly WhatsAppPerson[];
  nowMs: number;
  timeZone: string;
  onPick: (contactId: string) => void;
}) {
  const [query, setQuery] = useState("");
  const shown = findPeople(more, query);
  return (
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
              <PopoverClose className={ITEM} onClick={() => onPick(p.contactId)}>
                <span>{personName(p)}</span>
                <span className="text-xs text-muted-foreground">{chipWhen(p.lastMessageAt, nowMs, timeZone) ?? "no messages"}</span>
              </PopoverClose>
            </li>
          ))}
          {shown.length === 0 && <li className="px-2 py-1.5 text-muted-foreground">Nobody found</li>}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
