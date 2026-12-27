"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ChannelLogo } from "@/components/console/channel-logo";
import { StatusPill } from "@/components/console/status-pill";
import type { NeedsOkChannel, NeedsOkRow } from "@/hooks/use-needs-ok";
import { FIT, dayLabel, effectiveAt, inputValue, maxInput, minInput, noTimeSet, timeIsPast, timeProblem, whenLabel } from "@/lib/content-needs-ok";
import { timeToUtc } from "@/lib/content-create-versions";

/**
 * One channel of a waiting post: which app, what kind of post, how well it fits, when it goes out, and the two controls: change the time, and whether it posts here.
 * The time is edited in place between now and the post's useful-until day. Saving a time never approves the post.
 */
export function ChannelRow({ row, c, zone, now, editing, onEdit, onSaveTime, onChosen, onUseSuggested }: {
  row: NeedsOkRow;
  c: NeedsOkChannel;
  zone: string;
  now: Date;
  editing: boolean;
  onEdit: (open: boolean) => void;
  /** Saves the time; answers with the words of a refusal, or null. */
  onSaveTime: (at: string) => Promise<string | null>;
  onChosen: (chosen: boolean) => void;
  onUseSuggested: (at: string) => void;
}) {
  const inputId = useId();
  const hintId = useId();
  const field = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(() => inputValue(c, zone, now));
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const past = c.chosen && timeIsPast(c, now);
  const when = effectiveAt(c, now);
  const shown = past ? (c.suggestedAt ? whenLabel(c.suggestedAt, zone, now) : "") : whenLabel(c.at, zone, now);

  useEffect(() => {
    if (!editing) return;
    setValue(inputValue(c, zone, now));
    setProblem(null);
    field.current?.focus({ preventScroll: true });
    // reopened for this channel only; `c` and `now` change while it is open and must not reset what was typed
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);

  async function save() {
    const bad = timeProblem(value, zone, row.usefulUntil, new Date());
    if (bad) {
      setProblem(bad);
      field.current?.focus();
      return;
    }
    const at = timeToUtc(value, zone)!;
    setSaving(true);
    const words = await onSaveTime(at);
    setSaving(false);
    if (words) {
      setProblem(words);
      field.current?.focus();
    } else onEdit(false);
  }

  return (
    <li className={`grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-2.5 gap-y-1 border-t py-2.5 text-sm first:border-t-0 max-sm:grid-cols-[auto_minmax(0,1fr)]`} data-channel={c.channel}>
      <span aria-hidden className="pt-0.5"><ChannelLogo channel={c.channel} size={18} /></span>
      <span className={`flex min-w-0 flex-col gap-px ${c.chosen ? "" : "opacity-70"}`}>
        <b className="font-semibold">{c.name}{c.contentType ? ` · ${c.contentType}` : ""}</b>
        {c.fitWhy ? <span className="text-micro text-muted-foreground">{c.fitWhy}</span> : null}
      </span>
      <span className="flex flex-wrap items-center justify-end gap-1.5 max-sm:col-span-full max-sm:justify-start">
        {c.fit ? <StatusPill tone={FIT[c.fit].tone}>{FIT[c.fit].text}</StatusPill> : null}
        {c.chosen ? (
          <>
            {past ? <StatusPill tone="high">{noTimeSet(c) ? "Pick a time" : "Time passed"}</StatusPill> : null}
            {shown ? <span>{past ? `Suggested ${shown}` : shown}</span> : past ? <span className="text-muted-foreground">No time yet</span> : null}
            {past && c.suggestedAt ? <Button type="button" size="xs" variant="outline" onClick={() => onUseSuggested(c.suggestedAt!)} aria-label={`Use the suggested time for ${c.name}`}>Use it</Button> : null}
            <Button type="button" size="xs" variant="outline" aria-expanded={editing} aria-controls={editing ? inputId : undefined} data-nok={`time-${c.channel}`} onClick={() => onEdit(!editing)} aria-label={`Change time for ${c.name}`}>Change time</Button>
          </>
        ) : null}
        <label className="inline-flex cursor-pointer items-center gap-1 text-muted-foreground">
          <input type="checkbox" checked={c.chosen} onChange={(e) => onChosen(e.target.checked)} aria-label={`Post here: ${c.name}`} className="size-4 accent-primary" />
          Post here
        </label>
      </span>
      {editing ? (
        <div className="col-span-full flex flex-wrap items-center gap-2 rounded-lg bg-muted/60 px-2.5 py-2">
          <label htmlFor={inputId} className="font-medium">Goes out</label>
          <input
            ref={field}
            id={inputId}
            type="datetime-local"
            value={value}
            min={minInput(zone, now)}
            max={maxInput(row.usefulUntil, zone)}
            aria-describedby={hintId}
            aria-invalid={problem ? true : undefined}
            onChange={(e) => { setValue(e.target.value); setProblem(null); }}
            className="h-8 rounded-md border bg-background px-2 text-sm"
          />
          <Button type="button" size="sm" disabled={saving} onClick={() => void save()}>{saving ? "Saving…" : "Save time"}</Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => onEdit(false)}>Cancel</Button>
          <span id={hintId} role={problem ? "alert" : undefined} className={`basis-full text-micro ${problem ? "text-destructive-on-tint" : "text-muted-foreground"}`}>
            {problem ?? `${c.bestTime ? `Your best time on ${c.name}: ${c.bestTime}. ` : ""}${row.usefulUntil ? `It must go out by the end of ${dayLabel(row.usefulUntil, zone)}.` : ""}${when || c.bestTime || row.usefulUntil ? "" : "Pick a time in the future."}`}
          </span>
        </div>
      ) : null}
    </li>
  );
}
