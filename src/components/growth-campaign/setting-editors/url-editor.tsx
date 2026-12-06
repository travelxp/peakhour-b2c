"use client";

import * as React from "react";
import { Button } from "@ui-sdk/react/button";
import { Input } from "@ui-sdk/react/input";
import { EditorField, INPUT_CLS, SMALL_BTN_CLS, controlName } from "./parts";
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

/**
 * Keeps what is typed and passes on only a valid address. An address that is not valid is shown as invalid and is never saved, so the field never shows one
 * value while another is saved: the saved one is named under it, with a button to go back to it. An emptied field does not clear anything by itself. Clearing is
 * its own button, offered only where the setting starts unset; elsewhere the old value stays.
 */
export function UrlEditor({ row, channel, value, onChange, onClear, disabled }: EditorProps<string>) {
  const [draft, setDraft] = React.useState(value ?? "");
  React.useEffect(() => setDraft(value ?? ""), [value]);
  const text = draft.trim();
  const bad = text !== "" && !isHttpUrl(text);
  const empty = text === "";
  const differs = value !== undefined && text !== value;
  const canClear = row.default === null && onClear !== undefined && value !== undefined;
  const hint = bad ? "Use a full web address that starts with http:// or https://." : empty && value !== undefined && !canClear ? "This link cannot be empty." : undefined;
  const max = row.bounds?.maxLength;
  return (
    <div className="space-y-1">
      <EditorField label={controlName(channel, row)} hint={hint}>
        <Input type="url" value={draft} maxLength={max} placeholder={row.startText || "https://"} disabled={disabled} aria-invalid={bad || (empty && value !== undefined && !canClear)} className={INPUT_CLS}
          onValueChange={(v) => { setDraft(v); if (isHttpUrl(v)) onChange(v.trim()); }} />
      </EditorField>
      {(bad || empty) && differs && (
        <p className="flex flex-wrap items-center gap-2 text-micro text-muted-foreground" data-slot="url-saved">
          <span>Still saved: {value}</span>
          <Button aria-label={controlName(channel, row, "keep")} className={SMALL_BTN_CLS} disabled={disabled} onClick={() => setDraft(value ?? "")}>{canClear ? "Keep" : "Keep the current link"}</Button>
          {canClear && <Button aria-label={controlName(channel, row, "remove")} className={SMALL_BTN_CLS} disabled={disabled} onClick={() => { setDraft(""); onClear?.(); }}>Remove</Button>}
        </p>
      )}
      {canClear && !((bad || empty) && differs) && (
        <Button aria-label={controlName(channel, row, "remove")} className={SMALL_BTN_CLS} disabled={disabled} onClick={() => { setDraft(""); onClear?.(); }}>Remove the link</Button>
      )}
    </div>
  );
}
