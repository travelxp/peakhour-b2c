"use client";

import { ChoiceSelect, controlName } from "./parts";
import type { EditorProps } from "./types";

export function EnumEditor({ row, channel, value, onChange, disabled }: EditorProps<string>) {
  const current = value ?? (typeof row.default === "string" ? row.default : null);
  return <ChoiceSelect label={controlName(channel, row)} items={row.options ?? []} value={current} onChange={onChange} disabled={disabled} />;
}
