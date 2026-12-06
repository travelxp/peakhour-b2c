"use client";

import * as React from "react";
import { Input } from "@ui-sdk/react/input";
import { EditorField, INPUT_CLS, controlName } from "./parts";
import type { EditorProps } from "./types";

/** An http or https address. Anything else (`javascript:`, bare text) is refused here, as the api refuses it. */
export function isHttpUrl(text: string): boolean {
  try {
    const u = new URL(text.trim());
    return (u.protocol === "https:" || u.protocol === "http:") && u.hostname !== "";
  } catch {
    return false;
  }
}

/** Keeps what is typed, and passes on only a valid address. */
export function UrlEditor({ row, channel, value, onChange, disabled }: EditorProps<string>) {
  const [draft, setDraft] = React.useState(value ?? "");
  const bad = draft.trim() !== "" && !isHttpUrl(draft);
  const max = row.bounds?.maxLength;
  return (
    <EditorField label={controlName(channel, row)} hint={bad ? "Use a full web address that starts with http:// or https://." : undefined}>
      <Input type="url" value={draft} maxLength={max} placeholder={row.startText || "https://"} disabled={disabled} aria-invalid={bad} className={INPUT_CLS}
        onValueChange={(v) => { setDraft(v); if (isHttpUrl(v)) onChange(v.trim()); }} />
    </EditorField>
  );
}
