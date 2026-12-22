"use client";

import { Field, FieldLabel } from "@ui-sdk/react/field";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import { controlName } from "./parts";
import type { EditorProps } from "./types";

export function ToggleEditor({ row, channel, value, onChange, disabled }: EditorProps<boolean>) {
  const current = value ?? row.default === true;
  return (
    <Field className="flex items-center gap-2">
      <Switch checked={current} disabled={disabled} onCheckedChange={(next) => onChange(next)} className="inline-flex h-5 w-9 items-center rounded-full border bg-muted p-0.5 outline-none focus-visible:ring-2 focus-visible:ring-ring data-[checked]:bg-primary data-[disabled]:opacity-50">
        <SwitchThumb className="block size-4 rounded-full bg-background shadow transition-transform data-[checked]:translate-x-4" />
      </Switch>
      <FieldLabel className="text-sm font-normal">{controlName(channel, row)}</FieldLabel>
    </Field>
  );
}
