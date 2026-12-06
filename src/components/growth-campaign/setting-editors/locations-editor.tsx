"use client";

import * as React from "react";
import { CheckIcon } from "lucide-react";
import { useAsyncOptions } from "@ui-sdk/react/async-options";
import { Button } from "@ui-sdk/react/button";
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxItemIndicator, ComboboxList, ComboboxStatus } from "@ui-sdk/react/combobox";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { NumberInput, NumberInputControl } from "@ui-sdk/react/number-input";
import { googleAdsApi, type GoogleLocationOption } from "@/lib/api/google-ads";
import type { LocationEntry, LocationKind, LocationsValue } from "@/lib/channel-settings-spec";
import { ChoiceSelect, EditorField, INPUT_CLS, ITEM_CLS, POPUP_CLS, RemovableChip, SMALL_BTN_CLS, controlName } from "./parts";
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
export function LocationsEditor({ row, channel, value, onChange, disabled }: EditorProps<LocationsValue>) {
  const cur: LocationsValue = value ?? (row.default as LocationsValue | null) ?? { include: [], exclude: [] };
  const [name, setName] = React.useState("");
  const [kind, setKind] = React.useState("city");
  const max = row.bounds?.maxItems ?? 200;
  const total = cur.include.length + cur.exclude.length;
  const put = (e: LocationEntry, where: "include" | "exclude") => {
    if (total >= max || cur.include.some((x) => same(x, e)) || cur.exclude.some((x) => same(x, e))) return;
    onChange({ ...cur, [where]: [...cur[where], e] });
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
    onChange({ ...cur, [from]: cur[from].filter((x) => !same(x, e)), [to]: [...cur[to], to === "exclude" ? plain : e] });
  };
  const setRadius = (e: LocationEntry, km: number | null) =>
    onChange({ ...cur, include: cur.include.map((x) => (same(x, e) ? { ...x, ...(km ? { radiusKm: km } : { radiusKm: undefined }) } : x)) });
  const list = (where: "include" | "exclude", title: string) =>
    cur[where].length === 0 ? null : (
      <div className="space-y-1">
        <span className="block text-micro font-medium text-muted-foreground">{title}</span>
        <ul className="space-y-1">
          {cur[where].map((e) => (
            <li key={`${e.kind}:${e.key}`} className="flex flex-wrap items-center gap-2">
              <RemovableChip removeLabel={controlName(channel, row, `remove ${e.name}`)} disabled={disabled} onRemove={() => onChange({ ...cur, [where]: cur[where].filter((x) => !same(x, e)) })}>{e.name}</RemovableChip>
              {where === "include" && hasRadius(e) && (
                <Field className="flex items-center gap-1">
                  <FieldLabel className="sr-only">{controlName(channel, row, `radius ${e.name}`)}</FieldLabel>
                  <NumberInput value={e.radiusKm ?? null} min={1} max={800} disabled={disabled} onValueChange={(v) => setRadius(e, typeof v === "number" ? v : null)}>
                    <NumberInputControl placeholder="km" className="h-7 w-20 rounded-md border bg-background px-2 text-sm tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring" />
                  </NumberInput>
                  <span className="text-micro text-muted-foreground">km around</span>
                </Field>
              )}
              <Button aria-label={controlName(channel, row, `${where === "include" ? "leave out" : "include"} ${e.name}`)} className="text-micro underline" disabled={disabled} onClick={() => move(e, where)}>{where === "include" ? "Leave out" : "Include"}</Button>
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
        <div className="flex flex-wrap items-start gap-2">
          <ChoiceSelect label={controlName(channel, row, "kind of place")} items={KINDS} value={kind} onChange={setKind} disabled={disabled} />
          <EditorField label={controlName(channel, row)}>
            <Input value={name} placeholder={kind === "country" ? "IN, GB or a country name" : "A place"} disabled={disabled || total >= max} className={INPUT_CLS}
              onValueChange={(v) => setName(v)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); typed("include"); } }} />
          </EditorField>
          <Button aria-label={controlName(channel, row, "add")} className={SMALL_BTN_CLS} disabled={disabled || !name.trim() || total >= max} onClick={() => typed("include")}>Add</Button>
          <Button aria-label={controlName(channel, row, "leave out")} className={SMALL_BTN_CLS} disabled={disabled || !name.trim() || total >= max} onClick={() => typed("exclude")}>Leave out</Button>
        </div>
      )}
      {list("include", "Reach")}
      {list("exclude", "Leave out")}
    </div>
  );
}
