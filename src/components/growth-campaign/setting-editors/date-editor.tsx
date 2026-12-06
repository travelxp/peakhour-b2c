"use client";

import { DateInput } from "@ui-sdk/react/date-input";
import { EditorField, controlName } from "./parts";
import type { EditorProps } from "./types";
import type { DateRangeValue } from "@/lib/channel-settings-spec";

const DATE_CLS = "inline-flex h-8 items-center gap-0.5 rounded-md border bg-background px-2 text-sm focus-within:ring-2 focus-within:ring-ring data-[disabled]:opacity-50";

export function DateEditor({ row, channel, value, onChange, disabled }: EditorProps<string>) {
  return (
    <EditorField label={controlName(channel, row)}>
      <DateInput value={value ?? null} disabled={disabled} className={DATE_CLS} onValueChange={(v) => { if (typeof v === "string" && v) onChange(v); }} />
    </EditorField>
  );
}

/** A start and an end day. The end cannot come before the start. */
export function DateRangeEditor({ row, channel, value, onChange, disabled }: EditorProps<DateRangeValue>) {
  const cur = value ?? (row.default as DateRangeValue | null) ?? { start: "", end: "" };
  const bad = cur.start && cur.end && cur.end < cur.start;
  return (
    <div className="flex flex-wrap items-end gap-3">
      <EditorField label={controlName(channel, row, "start")}>
        <DateInput value={cur.start || null} disabled={disabled} className={DATE_CLS} onValueChange={(v) => { if (typeof v === "string" && v) onChange({ ...cur, start: v }); }} />
      </EditorField>
      <EditorField label={controlName(channel, row, "end")} hint={bad ? "The end is before the start." : undefined}>
        <DateInput value={cur.end || null} disabled={disabled} className={DATE_CLS} onValueChange={(v) => { if (typeof v === "string" && v) onChange({ ...cur, end: v }); }} />
      </EditorField>
    </div>
  );
}
