"use client";

import * as React from "react";
import { Button } from "@ui-sdk/react/button";
import { Input } from "@ui-sdk/react/input";
import { EditorField, INPUT_CLS, RemovableChip, SMALL_BTN_CLS, controlName } from "./parts";
import { MetaDetailedEditor } from "./meta-detailed-editor";
import type { EditorProps } from "./types";

/** A list of short texts, typed one at a time. Meta's detailed targeting is searched instead (RG-M-08) and saves the same strings. */
export function TextListEditor(props: EditorProps<string[]>) {
  return props.channel === "meta" && props.row.key === "detailed_targeting" ? <MetaDetailedEditor {...props} /> : <TypedTextList {...props} />;
}

function TypedTextList({ row, channel, value, onChange, disabled }: EditorProps<string[]>) {
  const [draft, setDraft] = React.useState("");
  const list = value ?? (Array.isArray(row.default) ? (row.default as string[]) : []);
  const max = row.bounds?.maxItems;
  const full = max !== undefined && list.length >= max;
  const text = draft.trim();
  const add = () => {
    if (!text || full || list.includes(text)) return;
    onChange([...list, text]);
    setDraft("");
  };
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <EditorField label={controlName(channel, row)} hint={row.bounds?.maxLength ? `Each up to ${row.bounds.maxLength} characters` : undefined}>
          <Input value={draft} maxLength={row.bounds?.maxLength} placeholder="Type one, then add it" disabled={disabled || full} className={INPUT_CLS}
            onValueChange={(v) => setDraft(v)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
        </EditorField>
        <Button aria-label={controlName(channel, row, "add")} className={SMALL_BTN_CLS} disabled={disabled || full || !text || list.includes(text)} onClick={add}>Add</Button>
      </div>
      {list.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {list.map((t) => <li key={t}><RemovableChip removeLabel={controlName(channel, row, `remove ${t}`)} disabled={disabled} onRemove={() => onChange(list.filter((x) => x !== t))}>{t}</RemovableChip></li>)}
        </ul>
      )}
    </div>
  );
}
