"use client";

import { Input } from "@ui-sdk/react/input";
import { EditorField, INPUT_CLS, controlName } from "./parts";
import type { EditorProps } from "./types";

export function TextEditor({ row, channel, value, onChange, disabled }: EditorProps<string>) {
  const max = row.bounds?.maxLength;
  const current = value ?? "";
  return (
    <EditorField label={controlName(channel, row)} hint={max ? `${current.length} of ${max} characters` : undefined}>
      <Input value={current} maxLength={max} placeholder={row.startText} disabled={disabled} className={INPUT_CLS} onValueChange={(v) => onChange(v)} />
    </EditorField>
  );
}
