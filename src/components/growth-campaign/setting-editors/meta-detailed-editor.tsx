"use client";

import * as React from "react";
import { Button } from "@ui-sdk/react/button";
import { Input } from "@ui-sdk/react/input";
import { detailedLabel, parseDetailed, detailedString, sameDetailed } from "@/lib/meta-targeting-values";
import { MetaTargetingSearch } from "./meta-targeting-search";
import { ChoiceSelect, EditorField, INPUT_CLS, RemovableChip, SMALL_BTN_CLS, controlName } from "./parts";
import type { EditorProps } from "./types";

const KINDS = [{ value: "interest", label: "Interests" }, { value: "behavior", label: "Behaviours" }];

/**
 * Meta detailed targeting (interests and behaviours): searched in Meta's catalogue, shown as chips. The list holds exactly what it always held, one
 * `kind:id:name` string per entry, so the api's save route and every stored plan are unchanged. Typing `kind:id:name` by hand stays under "Advanced".
 */
export function MetaDetailedEditor({ row, channel, value, onChange, disabled }: EditorProps<string[]>) {
  const [kind, setKind] = React.useState<"interest" | "behavior">("interest");
  const [advanced, setAdvanced] = React.useState(false);
  const [draft, setDraft] = React.useState("");
  const list = value ?? (Array.isArray(row.default) ? (row.default as string[]) : []);
  const max = row.bounds?.maxItems;
  const full = max !== undefined && list.length >= max;
  const text = draft.trim();
  const duplicate = list.some((x) => sameDetailed(x, text));
  /** True when the entry was appended. */
  const add = (entry: string): boolean => {
    if (!entry || full || list.some((x) => sameDetailed(x, entry))) return false;
    onChange([...list, entry]);
    return true;
  };
  // Two entries of one name are told apart by their id, in the chip and in its remove button.
  const nameOf = (t: string) => detailedLabel(t);
  const labelOf = (t: string) => (list.filter((x) => nameOf(x) === nameOf(t)).length > 1 ? `${nameOf(t)} (${parseDetailed(t)?.id ?? t})` : nameOf(t));
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-start gap-2">
        <ChoiceSelect label={controlName(channel, row, "kind")} items={KINDS} value={kind} onChange={(v) => setKind(v as "interest" | "behavior")} disabled={disabled} />
        <MetaTargetingSearch kind={kind} label={controlName(channel, row, "search")} retryLabel={controlName(channel, row, "retry search")} placeholder={kind === "interest" ? "Search interests" : "Search behaviours"} disabled={disabled || full}
          onPick={(item) => { if (item.kind === "interest" || item.kind === "behavior") add(detailedString(item.kind, item, row.bounds?.maxLength)); }} />
      </div>
      {full ? <p className="text-micro text-muted-foreground">You can add up to {max}.</p> : null}
      {list.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {list.map((t) => <li key={t}><RemovableChip removeLabel={controlName(channel, row, `remove ${labelOf(t)}`)} disabled={disabled} onRemove={() => onChange(list.filter((x) => x !== t))}>{labelOf(t)}</RemovableChip></li>)}
        </ul>
      )}
      <Button aria-label={`${advanced ? "Hide advanced" : "Advanced"}: ${controlName(channel, row, "advanced")}`} aria-expanded={advanced} className="text-micro underline" onClick={() => setAdvanced(!advanced)}>{advanced ? "Hide advanced" : "Advanced"}</Button>
      {advanced && (
        <div className="flex flex-wrap items-center gap-2">
          <EditorField label={controlName(channel, row, "kind:id:name")} hint={row.also}>
            <Input value={draft} maxLength={row.bounds?.maxLength} placeholder="interests:6003107902433:Yoga" disabled={disabled || full} className={INPUT_CLS}
              onValueChange={(v) => setDraft(v)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (add(text)) setDraft(""); } }} />
          </EditorField>
          <Button aria-label={controlName(channel, row, "add")} className={SMALL_BTN_CLS} disabled={disabled || full || !text || duplicate} onClick={() => { if (add(text)) setDraft(""); }}>Add</Button>
        </div>
      )}
    </div>
  );
}
