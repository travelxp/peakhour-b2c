"use client";

import * as React from "react";
import { CheckIcon, XIcon } from "lucide-react";
import { Combobox, ComboboxChip, ComboboxChipRemove, ComboboxChips, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxItemIndicator, ComboboxList, ComboboxValue } from "@ui-sdk/react/combobox";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import { useWaProducts } from "@/hooks/use-wa-marketing";
import { CHIP_CLS, ICON_BTN_CLS, INPUT_CLS, ITEM_CLS, POPUP_CLS, controlName } from "./parts";
import type { EditorProps } from "./types";

/** Products from the store's catalogue. `ProductPicker` is the same control for the plan's own product list (the "+ Product" chip). */
export function ProductPicker({ label, removeName, value, onChange, disabled, max, onLabels, allow }: { label: string; removeName: (n: string) => string; value: string[]; onChange: (v: string[]) => void; disabled?: boolean; max?: number; /** Hears the names of the products it has seen (Ask answers say the name, not only the id). */ onLabels?: (names: Record<string, string>) => void; /** Lists only the products this says yes to. */ allow?: (id: string) => boolean }) {
  const [q, setQ] = React.useState("");
  const found = useWaProducts(q, true);
  // A chosen product keeps its name after a later search no longer lists it.
  const [known, setKnown] = React.useState<Record<string, string>>({});
  React.useEffect(() => {
    if (found.data?.length) setKnown((k) => ({ ...k, ...Object.fromEntries(found.data!.map((p) => [p.sourceProductId, p.title])) }));
  }, [found.data]);
  React.useEffect(() => { onLabels?.(known); }, [known, onLabels]);
  const options = (found.data ?? []).filter((p) => !allow || allow(p.sourceProductId)).map((p) => ({ value: p.sourceProductId, label: p.title }));
  for (const id of value) if (!options.some((o) => o.value === id)) options.push({ value: id, label: known[id] ?? id });
  const nameOf = (id: string) => known[id] ?? options.find((o) => o.value === id)?.label ?? id;
  return (
    <Combobox multiple filter={false} items={options} value={value} itemToLabel={nameOf} disabled={disabled} onQueryChange={(s) => setQ(s)}
      onValueChange={(v) => { const next = v as string[]; if (max === undefined || next.length <= max) onChange(next); }}>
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
          <ComboboxInput placeholder="Search your products" className={`${INPUT_CLS} h-6 min-w-32 flex-1 border-0`} />
        </ComboboxChips>
      </Field>
      <ComboboxContent className={POPUP_CLS}>
        {/* a failed read is never "no match" */}
        <ComboboxEmpty>{found.isError ? "Your products couldn't be read. Try again in a moment." : "No product matches."}</ComboboxEmpty>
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

export function ProductsEditor({ row, channel, value, onChange, disabled }: EditorProps<string[]>) {
  return <ProductPicker label={controlName(channel, row)} removeName={(n) => controlName(channel, row, `remove ${n}`)} value={value ?? []} onChange={onChange} disabled={disabled} max={row.bounds?.maxItems} />;
}
