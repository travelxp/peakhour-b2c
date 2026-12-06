"use client";

import * as React from "react";
import { Popover, PopoverClose, PopoverContent, PopoverDescription, PopoverTitle, PopoverTrigger } from "@ui-sdk/react/popover";
import { Button } from "@ui-sdk/react/button";
import { Input } from "@ui-sdk/react/input";
import { useChannelSettingsSpec } from "@/hooks/use-channel-settings-spec";
import { OFFER_KINDS, type PlanOffer } from "@/lib/api/campaign-plan";
import type { DraftChips } from "@/lib/campaign-chips";
import { SETTINGS_CHANNEL_ORDER, type SettingRow, type SettingsChannelKey } from "@/lib/channel-settings-spec";
import { cn } from "@/lib/utils";
import { AmountField, DayField } from "./sdk-controls";
import { ChoiceSelect, EditorField, INPUT_CLS, SMALL_BTN_CLS } from "./setting-editors/parts";
import { LocationsEditor } from "./setting-editors/locations-editor";
import { ProductPicker } from "./setting-editors/products-editor";
import type { LocationsValue } from "@/lib/channel-settings-spec";

const OFFER_WORDS: Record<(typeof OFFER_KINDS)[number], string> = { none: "No offer", percent: "Percent off", amount: "Amount off", free_delivery_over: "Free delivery over an order total" };

/** The offer as words and as kind, value and threshold. The words stay; the structure lets the api price the offer against the margin. */
export function OfferFields({ offer, text, currency, onChange }: { offer: PlanOffer | undefined; text: string; currency?: string; onChange: (next: { offer: PlanOffer | undefined; text: string }) => void }) {
  const kind = offer?.kind ?? "none";
  const set = (patch: Partial<PlanOffer> & { kind?: PlanOffer["kind"] }) => {
    const k = patch.kind ?? kind;
    if (k === "none") return onChange({ offer: { kind: "none" }, text });
    const next: PlanOffer = { kind: k, ...(k === "free_delivery_over" ? {} : { value: patch.value ?? (patch.kind ? undefined : offer?.value) }), ...(k === "free_delivery_over" ? { threshold: patch.threshold ?? (patch.kind ? undefined : offer?.threshold) } : {}) };
    onChange({ offer: next, text });
  };
  return (
    <div className="grid gap-3">
      <ChoiceSelect label="Offer kind" items={OFFER_KINDS.map((k) => ({ value: k, label: OFFER_WORDS[k] }))} value={kind} onChange={(v) => set({ kind: v as PlanOffer["kind"] })} />
      {(kind === "percent" || kind === "amount") && <AmountField label={kind === "percent" ? "Offer percent off" : `Offer amount off${currency ? ` (${currency})` : ""}`} value={offer?.value ?? null} min={1} max={kind === "percent" ? 90 : undefined} onChange={(v) => set({ value: v ?? undefined })} />}
      {kind === "free_delivery_over" && <AmountField label={`Offer order total for free delivery${currency ? ` (${currency})` : ""}`} value={offer?.threshold ?? null} min={1} onChange={(v) => set({ threshold: v ?? undefined })} />}
      <EditorField label="Offer in words">
        <Input value={text} placeholder="For example: free delivery over a set amount" className={INPUT_CLS} onValueChange={(v) => onChange({ offer, text: v })} />
      </EditorField>
    </div>
  );
}

const CHIP_TRIGGER = "inline-flex items-center rounded-full border border-dashed px-2.5 py-0.5 text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring";
const POPUP = "z-50 w-80 max-w-[calc(100vw-2rem)] space-y-3 rounded-lg border bg-popover p-4 text-sm text-popover-foreground shadow-md";

function ChipPopover({ label, title, description, set, children }: { label: string; title: string; description: string; set: boolean; children: React.ReactNode }) {
  return (
    <Popover>
      <PopoverTrigger className={cn(CHIP_TRIGGER, set && "border-brand/40 bg-brand-soft text-brand-ink")}>{label}</PopoverTrigger>
      <PopoverContent className={POPUP}>
        <PopoverTitle className="font-display text-sm font-semibold">{title}</PopoverTitle>
        <PopoverDescription className="text-micro text-muted-foreground">{description}</PopoverDescription>
        {children}
        <PopoverClose className={SMALL_BTN_CLS}>Done</PopoverClose>
      </PopoverContent>
    </Popover>
  );
}

/** The editable location row each channel offers, if any: where the "+ Where" chip writes. */
export function editableLocationRows(spec: Partial<Record<SettingsChannelKey, { rows: SettingRow[] }>>): Array<{ channel: SettingsChannelKey; row: SettingRow }> {
  return SETTINGS_CHANNEL_ORDER.flatMap((channel) => {
    const row = spec[channel]?.rows.find((r) => r.type === "locations" && r.availability === "editable");
    return row ? [{ channel, row }] : [];
  });
}

/** The five "+" chips on New campaign. Each opens a picker and writes into `chips`; nothing is created or spent here. */
export function DetailChips({ chips, onChange, currency }: { chips: DraftChips; onChange: (next: DraftChips) => void; currency?: string }) {
  const { spec } = useChannelSettingsSpec();
  const locationRows = editableLocationRows(spec);
  const patch = (p: Partial<DraftChips>) => onChange({ ...chips, ...p });
  return (
    <>
      <ChipPopover label="+ Product" title="Products" description="The products this campaign is about." set={chips.productIds.length > 0}>
        <ProductPicker label="Products for this campaign" removeName={(n) => `Remove product ${n}`} value={chips.productIds} onChange={(productIds) => patch({ productIds })} max={50} />
      </ChipPopover>
      <ChipPopover label="+ Budget" title="Total budget" description={`For the whole campaign${currency ? `, in ${currency}` : ""}.`} set={chips.budget !== undefined}>
        <AmountField label="Total budget" value={chips.budget ?? null} min={0} placeholder="For the whole campaign" onChange={(v) => patch({ budget: v && v > 0 ? v : undefined })} />
      </ChipPopover>
      <ChipPopover label="+ Offer" title="Offer" description="Checked against your margin before it starts." set={!!chips.offerText.trim() || (!!chips.offer && chips.offer.kind !== "none")}>
        <OfferFields offer={chips.offer} text={chips.offerText} currency={currency} onChange={({ offer, text }) => patch({ offer, offerText: text })} />
      </ChipPopover>
      <ChipPopover label="+ Where" title="Where" description={locationRows.length ? "The places to reach. Each channel's own settings can change them later." : "Name the places in words. Peakhour reads them into the plan."} set={!!chips.whereText.trim() || Object.keys(chips.settings).length > 0}>
        {locationRows.length ? (
          <div className="space-y-3">
            {locationRows.map(({ channel, row }) => (
              <LocationsEditor key={channel} row={row} channel={channel} value={chips.settings[channel]?.[row.key] as LocationsValue | undefined}
                onChange={(v) => patch({ settings: { ...chips.settings, [channel]: { ...(chips.settings[channel] ?? {}), [row.key]: v } } })} />
            ))}
          </div>
        ) : (
          <EditorField label="Where the ads should reach">
            <Input value={chips.whereText} placeholder="Kochi and Bengaluru" className={INPUT_CLS} onValueChange={(v) => patch({ whereText: v })} />
          </EditorField>
        )}
      </ChipPopover>
      <ChipPopover label="+ By when" title="By when" description="The first and the last day the ads run." set={!!chips.startDate || !!chips.endDate}>
        <div className="grid gap-3 sm:grid-cols-2">
          <DayField label="Starts" value={chips.startDate ?? ""} onChange={(v) => patch({ startDate: v })} />
          <DayField label="Ends" value={chips.endDate ?? ""} min={chips.startDate} onChange={(v) => patch({ endDate: v })} />
        </div>
        {chips.startDate && chips.endDate && chips.endDate < chips.startDate && <p className="text-micro text-destructive-on-tint">The end is before the start.</p>}
        <Button className={SMALL_BTN_CLS} onClick={() => patch({ startDate: undefined, endDate: undefined })}>Clear the dates</Button>
      </ChipPopover>
    </>
  );
}
