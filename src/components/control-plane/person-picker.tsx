"use client";

import { useId, useState } from "react";
import { Radio, RadioGroup } from "@ui-sdk/react/radio";
import dynamic from "next/dynamic";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { WhatsAppPerson } from "@/lib/api/control-plane";
import { chipWhen, personChips, personName } from "@/lib/whatsapp-people";

/** The menu (a popover and a search box) is code the chips do not need: it loads when the picker has more people than chips. */
const PersonMoreMenu = dynamic(() => import("./person-more-menu"), {
  ssr: false,
  loading: () => <span className={cn(buttonVariants({ variant: "outline", size: "sm" }), "rounded-full opacity-60")}>more</span>,
});

/** Extra fixed choices around the people (the Activity tab's "Everyone" and "Unknown numbers"). */
export interface PickerChoice {
  value: string;
  label: string;
}

const CHIP =
  "inline-flex cursor-pointer items-baseline gap-1.5 rounded-full border px-3 py-1 text-sm has-[[data-checked]]:border-primary has-[[data-checked]]:bg-primary has-[[data-checked]]:text-primary-foreground hover:bg-muted has-[[data-checked]]:hover:bg-primary has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring";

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
  const groupId = useId();
  // The person on show is always a chip, even when only the menu can reach them.
  const { chips, more } = personChips(people, people.some((p) => p.contactId === value) ? value : pinned);

  const chip = (key: string, v: string, text: string, when?: string | null) => (
    <label key={key} className={CHIP}>
      <Radio value={v} className="sr-only" />
      <span>{text}</span>
      {when && <span className="text-xs opacity-75">{when}</span>}
    </label>
  );

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-sm font-medium" id={groupId}>
        {label}
      </span>
      <RadioGroup aria-labelledby={groupId} value={value} onValueChange={(v) => v && onChange(v)} className="flex flex-wrap items-center gap-2">
        {before.map((c) => chip(c.value, c.value, c.label))}
        {chips.map((p) => chip(p.contactId, p.contactId, personName(p), chipWhen(p.lastMessageAt, nowMs, timeZone)))}
        {after.map((c) => chip(c.value, c.value, c.label))}
      </RadioGroup>
      {more.length > 0 && (
        <PersonMoreMenu
          more={more}
          nowMs={nowMs}
          timeZone={timeZone}
          onPick={(id) => {
            setPinned(id);
            onChange(id);
          }}
        />
      )}
    </div>
  );
}
