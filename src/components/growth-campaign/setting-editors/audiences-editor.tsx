"use client";

import { CheckIcon } from "lucide-react";
import { Combobox, ComboboxChip, ComboboxChipRemove, ComboboxChips, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxItemIndicator, ComboboxList, ComboboxValue } from "@ui-sdk/react/combobox";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import { XIcon } from "lucide-react";
import { useAudienceSets } from "@/hooks/use-audience-library";
import type { AudiencesValue } from "@/lib/channel-settings-spec";
import { CHIP_CLS, ICON_BTN_CLS, INPUT_CLS, ITEM_CLS, POPUP_CLS, controlName } from "./parts";
import type { EditorProps } from "./types";

function SetPicker({ label, removeName, options, value, onChange, disabled }: { label: string; removeName: (n: string) => string; options: Array<{ value: string; label: string }>; value: string[]; onChange: (v: string[]) => void; disabled?: boolean }) {
  const nameOf = (id: string) => options.find((o) => o.value === id)?.label ?? id;
  return (
    <Combobox multiple value={value} onValueChange={(v) => onChange(v as string[])} itemToLabel={nameOf} disabled={disabled}>
      <Field className="grid gap-1">
        <FieldLabel className="sr-only">{label}</FieldLabel>
        <ComboboxChips className="flex flex-wrap items-center gap-1.5 rounded-md border bg-background p-1">
          <ComboboxValue>
            {(s) => (s.value as string[]).map((id, i) => (
              <ComboboxChip key={id} value={id} className={CHIP_CLS}>
                {s.labels[i]}
                <ComboboxChipRemove aria-label={removeName(s.labels[i] as string)} className={ICON_BTN_CLS}><XIcon aria-hidden="true" className="size-3" /></ComboboxChipRemove>
              </ComboboxChip>
            ))}
          </ComboboxValue>
          <ComboboxInput placeholder="Add an audience" className={`${INPUT_CLS} h-6 min-w-32 flex-1 border-0`} />
        </ComboboxChips>
      </Field>
      <ComboboxContent className={POPUP_CLS}>
        <ComboboxEmpty>No audience matches.</ComboboxEmpty>
        <ComboboxList>
          {options.map((o) => (
            <ComboboxItem key={o.value} value={o.value} label={o.label} className={ITEM_CLS}>
              {o.label}
              <ComboboxItemIndicator><CheckIcon aria-hidden="true" className="size-4" /></ComboboxItemIndicator>
            </ComboboxItem>
          ))}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

/** Audiences from the audience library, to reach and to leave out. */
export function AudiencesEditor({ row, channel, value, onChange, disabled }: EditorProps<AudiencesValue>) {
  const sets = useAudienceSets({});
  const options = (sets.data?.sets ?? []).map((s) => ({ value: s.id, label: s.name }));
  const cur = value ?? { include: [], exclude: [] };
  return (
    <div className="space-y-2">
      <SetPicker label={controlName(channel, row)} removeName={(n) => controlName(channel, row, `remove ${n}`)} options={options} value={cur.include} disabled={disabled} onChange={(include) => onChange({ ...cur, include })} />
      <SetPicker label={controlName(channel, row, "audiences to leave out")} removeName={(n) => controlName(channel, row, `stop leaving out ${n}`)} options={options} value={cur.exclude} disabled={disabled} onChange={(exclude) => onChange({ ...cur, exclude })} />
      {sets.isError && <span className="block text-micro text-muted-foreground">The audience library could not be read just now.</span>}
    </div>
  );
}
