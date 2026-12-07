"use client";

import * as React from "react";
import { Button } from "@ui-sdk/react/button";
import { DateInput } from "@ui-sdk/react/date-input";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import { NumberInput, NumberInputControl } from "@ui-sdk/react/number-input";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import { Toggle } from "@ui-sdk/react/toggle";
import { priceLabel, type ConsolePrice } from "@/components/console/price";
import { cn } from "@/lib/utils";

/** An on/off switch with a stable name (never "on" or "off" in it: the state is the switch's own). */
export function SwitchControl({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (next: boolean) => void; disabled?: boolean }) {
  return (
    <Field className="inline-flex items-center">
      <FieldLabel className="sr-only">{label}</FieldLabel>
      <Switch checked={checked} disabled={disabled} onCheckedChange={(v) => onChange(v)} className="inline-flex h-5 w-9 shrink-0 items-center rounded-full border bg-muted p-0.5 outline-none focus-visible:ring-2 focus-visible:ring-ring data-[checked]:bg-primary data-[disabled]:opacity-50">
        <SwitchThumb className="block size-4 rounded-full bg-background shadow transition-transform data-[checked]:translate-x-4" />
      </Switch>
    </Field>
  );
}

/** A labelled whole-number field (money or a count). `null` is empty. */
export function AmountField({ label, value, onChange, min = 0, max, step, placeholder, visibleLabel = true }: { label: string; value: number | null; onChange: (next: number | null) => void; min?: number; max?: number; step?: number; placeholder?: string; visibleLabel?: boolean }) {
  return (
    <Field className="grid gap-1 text-sm">
      <FieldLabel className={visibleLabel ? "font-medium" : "sr-only"}>{label}</FieldLabel>
      <NumberInput value={value} min={min} max={max} step={step} onValueChange={(v) => onChange(typeof v === "number" && Number.isFinite(v) ? v : null)}>
        <NumberInputControl placeholder={placeholder} className="h-9 w-full rounded-md border bg-background px-2 text-sm tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring" />
      </NumberInput>
    </Field>
  );
}

/** A labelled calendar day. */
export function DayField({ label, value, onChange, min }: { label: string; value: string; onChange: (next: string) => void; min?: string }) {
  return (
    <Field className="grid gap-1 text-sm">
      <FieldLabel className="font-medium">{label}</FieldLabel>
      <DateInput value={value || null} min={min} onValueChange={(v) => { if (typeof v === "string" && v) onChange(v); }} className="inline-flex h-9 items-center gap-0.5 rounded-md border bg-background px-2 text-sm focus-within:ring-2 focus-within:ring-ring" />
    </Field>
  );
}

/** A pill that toggles (ui-sdk Toggle: its pressed state is the toggle's own, styled from `data-pressed`). */
export function PillButton({ pressed, onPressedChange, children, dashed, ...rest }: { pressed: boolean; onPressedChange: (next: boolean) => void; children: React.ReactNode; dashed?: boolean } & Omit<React.ComponentProps<typeof Toggle>, "pressed" | "onPressedChange" | "children">) {
  return (
    <Toggle {...rest} pressed={pressed} onPressedChange={onPressedChange} className={cn("inline-flex items-center gap-1 rounded-full border bg-background px-2.5 py-0.5 text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring data-[pressed]:border-primary data-[pressed]:bg-primary data-[pressed]:text-primary-foreground", dashed && "border-dashed")}>{children}</Toggle>
  );
}

const BUTTON_BASE = "inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md text-sm font-medium whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring data-[disabled]:pointer-events-none data-[disabled]:opacity-50";
const BUTTON_LOOK = {
  primary: "bg-primary text-primary-foreground hover:bg-primary/90",
  outline: "border bg-background hover:bg-accent",
  ghost: "hover:bg-accent",
} as const;
const BUTTON_SIZE = { default: "h-9 px-4", sm: "h-8 px-3" } as const;

/** A button an agent can find and press (ui-sdk Button), in the Console's look. `price` adds the Peaks label, as every priced button has it. */
export function ActionButton({ variant = "primary", size = "default", price, className, children, ...rest }: Omit<React.ComponentProps<typeof Button>, "className" | "children"> & { children?: React.ReactNode; variant?: keyof typeof BUTTON_LOOK; size?: keyof typeof BUTTON_SIZE; price?: ConsolePrice; className?: string }) {
  const label = priceLabel(price);
  // A priced control always asks the person, whatever the caller wrote: the sentence names the cost.
  const priced = typeof price === "number" ? price > 0 : !!price;
  const confirm = priced && !("data-agent-confirm" in rest) ? { "data-agent-confirm": `Spends Peaks${label ? ` (${label.replace(/^\s*·\s*/, "")})` : ""}.` } : {};
  return (
    <Button {...rest} {...confirm} className={cn(BUTTON_BASE, BUTTON_LOOK[variant], BUTTON_SIZE[size], className)}>
      {children}
      {label && <span className="font-normal opacity-75" data-slot="price">{label}</span>}
    </Button>
  );
}
