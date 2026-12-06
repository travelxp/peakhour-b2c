"use client";

import { NumberInput, NumberInputControl, NumberInputDecrement, NumberInputGroup, NumberInputIncrement } from "@ui-sdk/react/number-input";
import { MinusIcon, PlusIcon } from "lucide-react";
import { Field, FieldDescription, FieldLabel } from "@ui-sdk/react/field";
import { ICON_BTN_CLS, controlName } from "./parts";
import type { EditorProps } from "./types";

/** A number, or an amount of money in the plan's currency (`money`). */
export function NumberEditor({ row, channel, value, onChange, currency, disabled }: EditorProps<number>) {
  const money = row.type === "money";
  const whole = row.bounds?.integer === true;
  const current = value ?? (typeof row.default === "number" ? row.default : null);
  return (
    <Field className="grid gap-1">
      <FieldLabel className="sr-only">{controlName(channel, row)}</FieldLabel>
      <NumberInput value={current} min={row.bounds?.min ?? (money ? 0 : undefined)} max={row.bounds?.max} step={1} disabled={disabled} onValueChange={(v) => { if (typeof v === "number" && Number.isFinite(v) && (!whole || Number.isInteger(v))) onChange(v); }}>
        <NumberInputGroup className="flex max-w-xs items-center gap-1">
          <NumberInputDecrement aria-label={controlName(channel, row, "decrease")} className={ICON_BTN_CLS}><MinusIcon aria-hidden="true" className="size-3" /></NumberInputDecrement>
          <NumberInputControl className="h-8 w-32 rounded-md border bg-background px-2 text-sm tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring" />
          <NumberInputIncrement aria-label={controlName(channel, row, "increase")} className={ICON_BTN_CLS}><PlusIcon aria-hidden="true" className="size-3" /></NumberInputIncrement>
          {money && currency ? <span className="text-micro text-muted-foreground">{currency}</span> : null}
        </NumberInputGroup>
      </NumberInput>
      {whole || row.bounds?.max !== undefined ? <FieldDescription className="text-micro text-muted-foreground">{[whole ? "A whole number" : null, row.bounds?.max !== undefined ? `Up to ${row.bounds.max}` : null].filter(Boolean).join(". ")}</FieldDescription> : null}
    </Field>
  );
}

export const MoneyEditor = NumberEditor;
