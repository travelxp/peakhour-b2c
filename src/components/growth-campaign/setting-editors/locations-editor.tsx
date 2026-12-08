"use client";

import * as React from "react";
import { CheckIcon } from "lucide-react";
import { useAsyncOptions } from "@ui-sdk/react/async-options";
import { Button } from "@ui-sdk/react/button";
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxItemIndicator, ComboboxList, ComboboxStatus } from "@ui-sdk/react/combobox";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { googleAdsApi, type GoogleLocationOption } from "@/lib/api/google-ads";
import type { LocationEntry, LocationKind, LocationsValue } from "@/lib/channel-settings-spec";
import { locationEntry } from "@/lib/meta-targeting-values";
import { ChoiceSelect, EditorField, INPUT_CLS, ITEM_CLS, POPUP_CLS, RemovableChip, SMALL_BTN_CLS, controlName } from "./parts";
import { MetaTargetingSearch } from "./meta-targeting-search";
import type { EditorProps } from "./types";

const KINDS = [
  { value: "country", label: "Country" },
  { value: "region", label: "Region or state" },
  { value: "city", label: "City" },
  { value: "postcode", label: "Postcode" },
];

function kindOfGoogle(t?: string): LocationKind {
  const s = (t ?? "").toLowerCase();
  if (s.includes("country")) return "country";
  if (s.includes("postal")) return "postcode";
  if (s.includes("city") || s.includes("municipality")) return "city";
  return "region";
}

const hasRadius = (e: LocationEntry) => e.kind === "city" || e.kind === "pin";
/** Where a channel shows in whole places, a radius or a leave-out is refused at Start: the control is not offered, and the reason says why. */
const same = (a: LocationEntry, b: LocationEntry) => a.kind === b.kind && a.key === b.key;

/** Finds a place with Google's own location search. The result becomes a typed entry. */
function GooglePlaceSearch({ label, onPick, disabled }: { label: string; onPick: (e: LocationEntry) => void; disabled?: boolean }) {
  const seen = React.useRef(new Map<string, GoogleLocationOption>());
  const found = useAsyncOptions(
    async (q: string) => {
      if (q.trim().length < 2) return [];
      const r = await googleAdsApi.searchLocations(q.trim());
      return r.locations.map((l) => { seen.current.set(l.geoTargetConstant, l); return { value: l.geoTargetConstant, label: l.canonicalName ?? l.name }; });
    },
    { debounce: 300 },
  );
  return (
    <Combobox items={found.items} filter={false} status={found.status} disabled={disabled} value={null}
      onQueryChange={(q) => found.setQuery(q)}
      onValueChange={(v) => {
        const l = typeof v === "string" ? seen.current.get(v) : undefined;
        if (l) onPick({ kind: kindOfGoogle(l.targetType), key: l.geoTargetConstant, name: l.canonicalName ?? l.name, ...(l.countryCode ? { country: l.countryCode } : {}) });
      }}>
      <Field className="grid gap-1">
        <FieldLabel className="sr-only">{label}</FieldLabel>
        <ComboboxInput placeholder="Search a place" className={INPUT_CLS} />
      </Field>
      <ComboboxContent className={POPUP_CLS}>
        <ComboboxStatus>{(s) => (s.status === "error" ? "Google could not search just now." : s.loading ? "Searching" : "")}</ComboboxStatus>
        <ComboboxEmpty>{(s) => (s.empty && !s.loading ? "No place matches." : null)}</ComboboxEmpty>
        <ComboboxList>
          {(s) => (s.items as Array<{ value: string; label: string }>).map((i) => (
            <ComboboxItem key={i.value} value={i.value} label={i.label} className={ITEM_CLS}>
              {i.label}
              <ComboboxItemIndicator><CheckIcon aria-hidden="true" className="size-4" /></ComboboxItemIndicator>
            </ComboboxItem>
          ))}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

/** Places to reach and places to leave out. Google searches Google's own list; every other channel takes a typed place. */
export const RADIUS_PRESETS_KM = [10, 25, 40] as const;

export function LocationsEditor({ row, channel, value, onChange, disabled, places }: EditorProps<LocationsValue>) {
  const saved: LocationsValue = value ?? (row.default as LocationsValue | null) ?? { include: [], exclude: [] };
  // Changes are held here until Save: nothing is written on every keystroke or pick. Cancel drops them.
  const [cur, setCur] = React.useState<LocationsValue>(saved);
  React.useEffect(() => setCur(value ?? (row.default as LocationsValue | null) ?? { include: [], exclude: [] }), [value, row.default]);
  const dirty = JSON.stringify(cur) !== JSON.stringify(saved);
  // Closing the picker (Done, Escape, a click outside, another tab) with unsaved places saves them. They are never dropped without Cancel.
  const latest = React.useRef({ cur, dirty, onChange });
  React.useEffect(() => { latest.current = { cur, dirty, onChange }; });
  React.useEffect(() => () => { if (latest.current.dirty) latest.current.onChange(latest.current.cur); }, []);
  const [name, setName] = React.useState("");
  const [kind, setKind] = React.useState("city");
  const [advanced, setAdvanced] = React.useState(false);
  const max = row.bounds?.maxItems ?? 200;
  const total = cur.include.length + cur.exclude.length;
  const put = (e: LocationEntry, where: "include" | "exclude") => {
    if (total >= max || cur.include.some((x) => same(x, e)) || cur.exclude.some((x) => same(x, e))) return;
    setCur({ ...cur, [where]: [...cur[where], e] });
  };
  const typed = (where: "include" | "exclude") => {
    const n = name.trim();
    if (!n) return;
    const k = kind as LocationKind;
    const isCode = k === "country" && /^[A-Za-z]{2}$/.test(n);
    put({ kind: k, key: isCode ? n.toUpperCase() : n, name: isCode ? n.toUpperCase() : n }, where);
    setName("");
  };
  const move = (e: LocationEntry, from: "include" | "exclude") => {
    const to = from === "include" ? "exclude" : "include";
    const plain: LocationEntry = { kind: e.kind, key: e.key, name: e.name, ...(e.country ? { country: e.country } : {}) };
    setCur({ ...cur, [from]: cur[from].filter((x) => !same(x, e)), [to]: [...cur[to], to === "exclude" ? plain : e] });
  };
  const setRadius = (e: LocationEntry, km: number | null) =>
    setCur({ ...cur, include: cur.include.map((x) => (same(x, e) ? { ...x, ...(km ? { radiusKm: km } : { radiusKm: undefined }) } : x)) });
  const list = (where: "include" | "exclude", title: string) =>
    cur[where].length === 0 ? null : (
      <div className="space-y-1">
        <span className="block text-micro font-medium text-muted-foreground">{title}</span>
        <ul className="space-y-1">
          {cur[where].map((e) => (
            <li key={`${e.kind}:${e.key}`} className="flex flex-wrap items-center gap-2">
              <RemovableChip removeLabel={controlName(channel, row, `remove ${e.name}`)} disabled={disabled} onRemove={() => setCur({ ...cur, [where]: cur[where].filter((x) => !same(x, e)) })}>{e.name}</RemovableChip>
              {where === "include" && hasRadius(e) && !places?.noRadius && (
                <ChoiceSelect label={controlName(channel, row, `radius ${e.name}`)} disabled={disabled} value={e.radiusKm ? String(e.radiusKm) : "none"}
                  items={[{ value: "none", label: "No radius" }, ...RADIUS_PRESETS_KM.map((k) => ({ value: String(k), label: `${k} km around` })), ...(e.radiusKm && !(RADIUS_PRESETS_KM as readonly number[]).includes(e.radiusKm) ? [{ value: String(e.radiusKm), label: `${e.radiusKm} km around` }] : [])]}
                  onChange={(v) => setRadius(e, v === "none" ? null : Number(v))} />
              )}
              {where === "include" && places?.noRadius && e.radiusKm !== undefined && (
                <Button aria-label={controlName(channel, row, `remove radius ${e.name}`)} className="text-micro underline" disabled={disabled} onClick={() => setRadius(e, null)}>Remove its {e.radiusKm} km radius</Button>
              )}
              {!(where === "include" && places?.noExclude) && (
              <Button aria-label={controlName(channel, row, `${where === "include" ? "leave out" : "include"} ${e.name}`)} className="text-micro underline" disabled={disabled} onClick={() => move(e, where)}>{where === "include" ? "Leave out" : "Include"}</Button>
              )}
            </li>
          ))}
        </ul>
      </div>
    );
  return (
    <div className="space-y-2">
      {channel === "google" ? (
        <div className="flex flex-wrap items-center gap-2">
          <GooglePlaceSearch label={controlName(channel, row)} disabled={disabled || total >= max} onPick={(e) => put(e, "include")} />
        </div>
      ) : (
        <>
          {channel === "meta" && (
            <div className="flex flex-wrap items-center gap-2">
              <MetaTargetingSearch kind="location" label={controlName(channel, row, "search")} retryLabel={controlName(channel, row, "retry search")} placeholder="Search a place" disabled={disabled || total >= max}
                onPick={(item) => { const e = locationEntry(item); if (e) put(e, "include"); }} />
              <Button aria-label={`${advanced ? "Hide advanced" : "Advanced"}: ${controlName(channel, row, "advanced")}`} aria-expanded={advanced} className="text-micro underline" onClick={() => setAdvanced(!advanced)}>{advanced ? "Hide advanced" : "Advanced"}</Button>
            </div>
          )}
          {(channel !== "meta" || advanced) && (
        <div className="flex flex-wrap items-start gap-2">
          <ChoiceSelect label={controlName(channel, row, "kind of place")} items={KINDS} value={kind} onChange={setKind} disabled={disabled} />
          <EditorField label={controlName(channel, row)}>
            <Input value={name} placeholder={kind === "country" ? "IN, GB or a country name" : "A place"} disabled={disabled || total >= max} className={INPUT_CLS}
              onValueChange={(v) => setName(v)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); typed("include"); } }} />
          </EditorField>
          <Button aria-label={controlName(channel, row, "add")} className={SMALL_BTN_CLS} disabled={disabled || !name.trim() || total >= max} onClick={() => typed("include")}>Add</Button>
          {!places?.noExclude && <Button aria-label={controlName(channel, row, "leave out")} className={SMALL_BTN_CLS} disabled={disabled || !name.trim() || total >= max} onClick={() => typed("exclude")}>Leave out</Button>}
        </div>
          )}
        </>
      )}
      {(places?.noRadius || places?.noExclude) && <p data-slot="places-limit" className="text-micro text-muted-foreground">{places.noRadius}</p>}
      {list("include", "Reach")}
      {list("exclude", "Leave out")}
      <div className="flex items-center gap-2">
        <Button aria-label={controlName(channel, row, "save")} className={SMALL_BTN_CLS} disabled={disabled || !dirty} onClick={() => onChange(cur)}>Save places</Button>
        <Button aria-label={controlName(channel, row, "cancel")} className={SMALL_BTN_CLS} disabled={disabled || !dirty} onClick={() => setCur(saved)}>Cancel</Button>
      </div>
    </div>
  );
}
