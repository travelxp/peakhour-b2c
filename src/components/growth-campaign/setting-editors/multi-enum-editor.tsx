"use client";

import { ChoiceSelect, controlName } from "./parts";
import { TextListEditor } from "./text-list-editor";
import type { EditorProps } from "./types";

/** Several of the row's options. A row with no listed options takes typed entries instead. */
export function MultiEnumEditor(p: EditorProps<string[]>) {
  const { row, channel, value, onChange, disabled } = p;
  if (!row.options?.length) return <TextListEditor {...p} />;
  const current = value ?? (Array.isArray(row.default) ? (row.default as string[]) : []);
  return <ChoiceSelect multiple label={controlName(channel, row)} items={row.options} value={current} onChange={onChange} disabled={disabled} />;
}
