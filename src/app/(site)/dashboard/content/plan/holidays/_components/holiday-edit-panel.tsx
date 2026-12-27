"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PressBox } from "../../_components/press-box";
import { withHolidayFields } from "../seasonal-event-wire";
import { IDEAS_CHOICES, MONTH_LONG, datesFromRows, duplicateYear, nextYearToAdd, type DateRow, type SeasonalEvent, type SeasonalEventStatus } from "../../_lib/holiday-view";

const clientId = () => (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `e-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`);
const MAX_DATES = 20;
/** What the panel's fields say, as one string: the panel has unsaved words when this differs from what it opened with. */
const sigOf = (name: string, month: number, relevance: string, status: string, shipBy: string, rows: readonly DateRow[]): string => JSON.stringify([name, month, relevance, status, shipBy, rows.map((r) => [r.year, r.date])]);

/** What the panel opens on. `addYear` opens an existing date with one empty row for that year ("Add the 2027 date"). */
export interface EditTarget {
  event: SeasonalEvent | null;
  /** Where the event was in the saved list when the panel opened: a save applies to that position, and only if the entry there is still the one that was opened. */
  index: number | null;
  /** One number per opening. The panel seeds its fields once per opening, so a Reload that swaps in the newest list keeps what was typed. */
  openId: number;
  addYear?: string;
  /** The date was removed by someone else while the panel was open: what was typed is kept, and Save adds it again. */
  gone?: boolean;
}

/**
 * The edit panel: beside the list, only after Edit or Add a date (Plan decision 7). One line of why it matters, a date for each year (or only the
 * month), and the four answers to "Make ideas for it?". Remove asks first, in the same panel. The four fields the platform pack owns
 * (type, region, closureLikely, source) are carried through a save untouched.
 */
export function HolidayEditPanel({
  target,
  busy = false,
  onClose,
  onSave,
  onRemove,
  onDirtyChange,
  returnFocusTo,
}: {
  target: EditTarget | null;
  /** another save is running (the page's one flag): Save and Remove wait */
  busy?: boolean;
  onClose: () => void;
  /** Resolves when saved; rejects when not (the panel stays open with the words still in it). */
  onSave: (event: SeasonalEvent) => Promise<void>;
  onRemove: () => Promise<void>;
  /** True while the panel holds words that are not saved: the page turns the other Edit and Add buttons off. */
  onDirtyChange?: (dirty: boolean) => void;
  returnFocusTo: React.RefObject<HTMLElement | null>;
}) {
  const initial = target?.event ?? null;
  const uid = useId();
  const [name, setName] = useState("");
  const [month, setMonth] = useState(1);
  const [relevance, setRelevance] = useState("");
  const [shipBy, setShipBy] = useState("");
  const [status, setStatus] = useState<SeasonalEventStatus>("confirmed");
  const [rows, setRows] = useState<DateRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const seeded = useRef<number | null>(null);
  const [baseline, setBaseline] = useState("");

  // Seed once per opening: a refetch of the list while the panel is open must not wipe what was typed.
  useEffect(() => {
    if (!target || seeded.current === target.openId) return;
    seeded.current = target.openId;
    const e = target.event;
    setName(e?.name ?? "");
    setMonth(e?.month ?? 1);
    setRelevance(e?.relevance ?? "");
    setStatus(e?.status ?? "confirmed");
    setShipBy(e?.shipBy ?? "");
    const base: DateRow[] = e?.dates ? Object.entries(e.dates).sort(([a], [b]) => a.localeCompare(b)).map(([year, date]) => ({ rowId: clientId(), year, date })) : [];
    const seededRows = target.addYear ? [...base, { rowId: clientId(), year: target.addYear, date: "" }] : base;
    setRows(seededRows);
    setBaseline(sigOf(e?.name ?? "", e?.month ?? 1, e?.relevance ?? "", e?.status ?? "confirmed", e?.shipBy ?? "", seededRows));
    setSaving(false);
    setAsking(false);
    setFailed(null);
  }, [target]);
  useEffect(() => {
    if (!target) seeded.current = null;
  }, [target]);

  // a message about the last save is about the list as it was: a Reload that swaps in the newest list clears it
  useEffect(() => {
    setFailed(null);
  }, [target?.event, target?.gone]);
  const dirty = !!target && seeded.current === target.openId && sigOf(name, month, relevance, status, shipBy, rows) !== baseline;
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  const dup = duplicateYear(rows);
  const trimmed = name.trim();
  // A row the person started but did not finish would be dropped on save without a word, so it blocks the save instead.
  const unfinished = rows.some((r) => !/^\d{4}$/.test(r.year) || !/^\d{4}-\d{2}-\d{2}$/.test(r.date));
  const canSave = !!trimmed && !dup && !unfinished && !saving && !busy;

  const setRow = (id: string, date: string) => {
    const ok = /^\d{4}-\d{2}-\d{2}$/.test(date);
    setRows((rs) => rs.map((r) => (r.rowId === id ? { ...r, date, year: ok ? date.slice(0, 4) : r.year } : r)));
    // the month follows the first date, so a dated holiday is never filed under another month
    if (ok && rows[0]?.rowId === id) setMonth(Number(date.slice(5, 7)));
  };

  async function save() {
    if (!canSave) return;
    setSaving(true);
    setFailed(null);
    try {
      const wire: SeasonalEvent = withHolidayFields({ name: trimmed, month }, initial);
      const why = relevance.trim();
      if (why) wire.relevance = why;
      const dates = datesFromRows(rows);
      if (Object.keys(dates).length) wire.dates = dates;
      if (status !== "confirmed") wire.status = status;
      if (/^\d{4}-\d{2}-\d{2}$/.test(shipBy)) wire.shipBy = shipBy;
      await onSave(wire);
      onClose();
    } catch (err) {
      setFailed(err instanceof Error && err.message ? err.message : "Couldn't save. Your words are still here.");
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    setSaving(true);
    setFailed(null);
    try {
      await onRemove();
      onClose();
    } catch (err) {
      setFailed(err instanceof Error && err.message ? err.message : "Couldn't remove it. Nothing was changed.");
    } finally {
      setSaving(false);
    }
  }

  const label = initial ? `Edit: ${initial.name}` : "Add a date";
  return (
    <PressBox open={!!target} onClose={() => { if (!saving) onClose(); }} label={label} returnFocusTo={returnFocusTo}>
      <h2 className="font-display text-[0.9375rem] font-semibold">{initial ? <>Edit: {initial.name}</> : "Add a date"}</h2>
      {target?.gone ? <p role="status" className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm">Someone else removed this date. What you typed is kept: Save adds it again.</p> : null}
      {asking && initial ? (
        <div role="group" aria-label={`Remove ${initial.name}?`} className="flex flex-col gap-2 rounded-lg border border-primary p-3">
          <h3 className="font-display text-[0.9375rem] font-semibold">Remove {initial.name}?</h3>
          <p className="text-sm text-muted-foreground">No more ideas will be made for this day. Ideas you already have stay. You can add it again later.</p>
          <div className="flex flex-wrap gap-1.5">
            <Button variant="destructive" disabled={saving || busy} onClick={() => void remove()}>{saving ? "Removing…" : "Remove"}</Button>
            <Button variant="outline" disabled={saving} onClick={() => setAsking(false)}>Keep it</Button>
          </div>
        </div>
      ) : null}
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${uid}-name`}>Name</Label>
        <Input id={`${uid}-name`} value={name} maxLength={128} onChange={(e) => setName(e.target.value)} placeholder="For example: Diwali" />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${uid}-why`}>Why it matters to your customers</Label>
        <Input id={`${uid}-why`} value={relevance} maxLength={256} onChange={(e) => setRelevance(e.target.value)} placeholder="For example: gift boxes for the festival" />
        <p className="text-micro text-muted-foreground">One line. Ideas for this day start from it.</p>
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${uid}-ship`}>Last day to ship (optional)</Label>
        <Input id={`${uid}-ship`} type="date" value={shipBy} onChange={(e) => setShipBy(e.target.value)} className="h-8" />
        <p className="text-micro text-muted-foreground">Shown on the date, for example &ldquo;orders must ship by 18 Dec&rdquo;.</p>
      </div>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1 text-sm font-medium">When</legend>
        {rows.map((r, n) => (
          <div key={r.rowId} className="flex items-center gap-1.5">
            <Input type="date" aria-label={r.year && /^\d{4}$/.test(r.year) ? `Date for ${r.year}` : `Date ${n + 1}`} value={r.date} aria-invalid={dup === r.year && /^\d{4}$/.test(r.year)} onChange={(e) => setRow(r.rowId, e.target.value)} className="h-8 flex-1" />
            <Button type="button" size="sm" variant="ghost" aria-label={r.year ? `Remove the ${r.year} date` : "Remove this date"} onClick={() => setRows((rs) => rs.filter((x) => x.rowId !== r.rowId))}>✕</Button>
          </div>
        ))}
        <Button type="button" size="sm" variant="outline" className="self-start" disabled={rows.length >= MAX_DATES} onClick={() => setRows((rs) => [...rs, { rowId: clientId(), year: nextYearToAdd(rs), date: "" }])}>
          {rows.length ? "Add another year" : "Add a date"}
        </Button>
        <div className="flex flex-wrap items-center gap-2 text-micro text-muted-foreground">
          <span id={`${uid}-month`}>No exact day? Pick only the month:</span>
          <Select value={String(month)} onValueChange={(v) => setMonth(Number(v))}>
            <SelectTrigger aria-labelledby={`${uid}-month`} className="h-7 w-36"><SelectValue /></SelectTrigger>
            <SelectContent>{MONTH_LONG.slice(1).map((m, i) => <SelectItem key={m} value={String(i + 1)}>{m}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </fieldset>
      {unfinished && !dup ? <p className="text-sm text-muted-foreground">Pick a date for each row, or take the row out, then save.</p> : null}
      {dup ? <p role="alert" className="text-sm text-destructive">{dup} is in the list twice. Keep one date for each year, then save.</p> : null}
      <div className="flex flex-col gap-1.5" role="group" aria-labelledby={`${uid}-ideas`}>
        <span id={`${uid}-ideas`} className="text-sm font-medium">Make ideas for it?</span>
        <RadioGroup value={status} onValueChange={(v) => setStatus(v as SeasonalEventStatus)} aria-label="Make ideas for it" className="gap-1.5">
          {IDEAS_CHOICES.map((c) => (
            <Label key={c.value} className="flex cursor-pointer items-center gap-2 font-normal">
              <RadioGroupItem value={c.value} /> {c.label}
            </Label>
          ))}
        </RadioGroup>
      </div>
      {failed ? <p role="alert" className="text-sm text-destructive">{failed}</p> : null}
      <div className="flex flex-wrap items-center gap-1.5">
        <Button size="sm" disabled={!canSave} onClick={() => void save()}>{saving && !asking ? "Saving…" : <>Save <span className="font-normal opacity-75">· free</span></>}</Button>
        <Button size="sm" variant="ghost" disabled={saving} onClick={onClose}>Cancel</Button>
        {initial ? <Button size="sm" variant="outline" className="text-destructive" disabled={saving || busy || asking} onClick={() => setAsking(true)}>Remove</Button> : null}
      </div>
    </PressBox>
  );
}
