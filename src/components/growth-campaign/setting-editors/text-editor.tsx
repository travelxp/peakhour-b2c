"use client";

import { Input } from "@ui-sdk/react/input";
import { EditorField, INPUT_CLS, controlName } from "./parts";
import type { EditorProps } from "./types";

/** No text row takes more than this unless its own bound says so. */
export const TEXT_LIMIT = 500;

export function TextEditor({ row, channel, value, onChange, disabled }: EditorProps<string>) {
  const max = row.bounds?.maxLength ?? TEXT_LIMIT;
  const current = value ?? "";
  return (
    <EditorField label={controlName(channel, row)} hint={`${current.length} of ${max} characters`}>
      <Input value={current} maxLength={max} placeholder={row.startText} disabled={disabled} className={INPUT_CLS} onValueChange={(v) => { if (v.length <= max) onChange(v); }} />
    </EditorField>
  );
}
