"use client";

import { CheckIcon, ChevronDownIcon } from "lucide-react";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import { Select, SelectContent, SelectItem, SelectItemIndicator, SelectTrigger, SelectValue } from "@ui-sdk/react/select";

export interface Choice {
  value: string;
  label: string;
  note?: string;
}

const TRIGGER = "flex h-8 w-full min-w-28 items-center justify-between gap-2 rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring data-[disabled]:opacity-50 data-[placeholder]:text-muted-foreground";
const POPUP = "z-50 max-h-(--available-height) min-w-(--anchor-width) overflow-auto rounded-md border bg-popover p-1 text-sm text-popover-foreground shadow-md";
const ITEM = "flex cursor-default items-center justify-between gap-3 rounded-sm px-2 py-1.5 outline-none data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground data-[disabled]:opacity-50";

type Common = { label: string; items: readonly Choice[]; placeholder?: string; disabled?: boolean; className?: string };

/** One value from a short list, or several (`multiple`). The label is read by screen readers and agents; the screen shows the value. */
export function ChoiceSelect(props: Common & { multiple?: false; value: string; onChange: (v: string) => void }): React.ReactElement;
export function ChoiceSelect(props: Common & { multiple: true; value: string[]; onChange: (v: string[]) => void }): React.ReactElement;
export function ChoiceSelect(props: Common & { multiple?: boolean; value: string | string[]; onChange: (v: never) => void }): React.ReactElement {
  const { label, items, placeholder, disabled, className } = props;
  const list = items.map((i) => ({ value: i.value, label: i.label }));
  const body = (
    <>
      <SelectTrigger className={TRIGGER}>
        <SelectValue />
        <ChevronDownIcon aria-hidden="true" className="size-4 shrink-0 opacity-60" />
      </SelectTrigger>
      <SelectContent className={POPUP}>
        {items.map((i) => (
          <SelectItem key={i.value} value={i.value} className={ITEM}>
            <span>
              {i.label}
              {i.note ? <span className="block text-micro text-muted-foreground">{i.note}</span> : null}
            </span>
            <SelectItemIndicator>
              <CheckIcon aria-hidden="true" className="size-4" />
            </SelectItemIndicator>
          </SelectItem>
        ))}
      </SelectContent>
    </>
  );
  return (
    <Field className={className ?? "grid gap-1"}>
      <FieldLabel className="sr-only">{label}</FieldLabel>
      {props.multiple ? (
        <Select items={list} multiple value={props.value as string[]} placeholder={placeholder ?? "None"} disabled={disabled} onValueChange={(v) => props.onChange(v as never)}>
          {body}
        </Select>
      ) : (
        <Select
          items={list}
          value={props.value as string}
          placeholder={placeholder ?? "Choose"}
          disabled={disabled}
          onValueChange={(v) => {
            if (typeof v === "string") props.onChange(v as never);
          }}
        >
          {body}
        </Select>
      )}
    </Field>
  );
}
