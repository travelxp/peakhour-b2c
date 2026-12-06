"use client";

import { Checkbox, CheckboxIndicator } from "@ui-sdk/react/checkbox";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import { CheckIcon } from "lucide-react";
import type { ScheduleValue } from "@/lib/channel-settings-spec";
import { controlName } from "./parts";
import type { EditorProps } from "./types";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const HOURS = [{ id: "morning", label: "Morning, 6 to 12", from: 6, to: 12 }, { id: "afternoon", label: "Afternoon, 12 to 18", from: 12, to: 18 }, { id: "evening", label: "Evening, 18 to 24", from: 18, to: 24 }, { id: "night", label: "Night, 0 to 6", from: 0, to: 6 }];

/**
 * Hours of the week the ads may show: tick a day part. No ticks means all hours. The value is the list of slots (day, hour) the api stores;
 * a bid change per slot is not edited here.
 */
export function ScheduleEditor({ row, channel, value, onChange, disabled }: EditorProps<ScheduleValue>) {
  const slots = value?.slots ?? [];
  const has = (d: number, h: { from: number; to: number }) => { for (let x = h.from; x < h.to; x++) if (!slots.some((s) => s.day === d && s.hour === x)) return false; return true; };
  const toggle = (d: number, h: { from: number; to: number }, on: boolean) => {
    const rest = slots.filter((s) => !(s.day === d && s.hour >= h.from && s.hour < h.to));
    const add = on ? Array.from({ length: h.to - h.from }, (_, i) => ({ day: d, hour: h.from + i, ...(slots.find((s) => s.day === d && s.hour === h.from + i)?.bidPercent !== undefined ? { bidPercent: slots.find((s) => s.day === d && s.hour === h.from + i)!.bidPercent } : {}) })) : [];
    onChange({ slots: [...rest, ...add].sort((a, b) => a.day - b.day || a.hour - b.hour) });
  };
  return (
    <div className="space-y-1">
      <span className="block text-micro text-muted-foreground">{slots.length === 0 ? "All hours. Tick the parts of the day the ads may show." : `${slots.length} hours a week`}</span>
      <div className="grid gap-1 sm:grid-cols-[7rem_repeat(4,minmax(0,1fr))]">
        {DAYS.map((day, d) => (
          <div key={day} className="contents">
            <span className="self-center text-sm">{day}</span>
            {HOURS.map((h) => (
              <Field key={h.id} className="flex items-center gap-1.5">
                <Checkbox checked={has(d, h)} disabled={disabled} onCheckedChange={(c) => toggle(d, h, c === true)} className="inline-flex size-4 items-center justify-center rounded border bg-background data-[checked]:bg-primary data-[checked]:text-primary-foreground">
                  <CheckboxIndicator aria-hidden="true"><CheckIcon className="size-3" /></CheckboxIndicator>
                </Checkbox>
                <FieldLabel className="sr-only">{controlName(channel, row, `${day} ${h.id}`)}</FieldLabel>
                <span aria-hidden="true" className="text-micro">{h.id}</span>
              </Field>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
