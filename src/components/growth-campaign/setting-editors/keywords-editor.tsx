"use client";

import * as React from "react";
import { Button } from "@ui-sdk/react/button";
import { Input } from "@ui-sdk/react/input";
import type { KeywordEntry, KeywordMatch, KeywordsValue } from "@/lib/channel-settings-spec";
import { ChoiceSelect, EditorField, INPUT_CLS, RemovableChip, SMALL_BTN_CLS, controlName } from "./parts";
import type { EditorProps } from "./types";

const MATCHES = [
  { value: "broad", label: "Broad match" },
  { value: "phrase", label: "Phrase match" },
  { value: "exact", label: "Exact match" },
];
/** A keyword is at most this long; a longer one is refused, as the channels refuse it. */
export const KEYWORD_LIMIT = 80;
const MARK: Record<KeywordMatch, (t: string) => string> = { broad: (t) => t, phrase: (t) => `"${t}"`, exact: (t) => `[${t}]` };

/** Keywords with their match type, and negatives (what the ads must not show for). */
export function KeywordsEditor({ row, channel, value, onChange, disabled }: EditorProps<KeywordsValue>) {
  const cur = value ?? { keywords: [], negatives: [] };
  const [text, setText] = React.useState("");
  const [match, setMatch] = React.useState<KeywordMatch>("phrase");
  const t = text.trim();
  const dup = (list: KeywordEntry[]) => list.some((k) => k.text.toLowerCase() === t.toLowerCase() && k.match === match);
  const add = (where: "keywords" | "negatives") => {
    if (!t || t.length > KEYWORD_LIMIT || dup(cur[where])) return;
    onChange({ ...cur, [where]: [...cur[where], { text: t, match }] });
    setText("");
  };
  const list = (where: "keywords" | "negatives", title: string) =>
    cur[where].length === 0 ? null : (
      <div className="space-y-1">
        <span className="block text-micro font-medium text-muted-foreground">{title}</span>
        <ul className="flex flex-wrap gap-1.5">
          {cur[where].map((k) => (
            <li key={`${k.match}:${k.text}`}>
              <RemovableChip removeLabel={controlName(channel, row, `remove ${where === "keywords" ? "keyword" : "negative"} ${k.text}`)} disabled={disabled}
                onRemove={() => onChange({ ...cur, [where]: cur[where].filter((x) => x !== k) })}>{MARK[k.match](k.text)}</RemovableChip>
            </li>
          ))}
        </ul>
      </div>
    );
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-start gap-2">
        <EditorField label={controlName(channel, row)}>
          <Input value={text} placeholder="A keyword" disabled={disabled} className={INPUT_CLS} maxLength={KEYWORD_LIMIT} onValueChange={(v) => setText(v.slice(0, KEYWORD_LIMIT))} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add("keywords"); } }} />
        </EditorField>
        <ChoiceSelect label={controlName(channel, row, "match type")} items={MATCHES} value={match} onChange={(v) => setMatch(v as KeywordMatch)} disabled={disabled} />
        <Button aria-label={controlName(channel, row, "add")} className={SMALL_BTN_CLS} disabled={disabled || !t || dup(cur.keywords)} onClick={() => add("keywords")}>Add keyword</Button>
        <Button aria-label={controlName(channel, row, "add negative")} className={SMALL_BTN_CLS} disabled={disabled || !t || dup(cur.negatives)} onClick={() => add("negatives")}>Add as negative</Button>
      </div>
      {list("keywords", "Keywords")}
      {list("negatives", "Negatives: never show for")}
    </div>
  );
}
