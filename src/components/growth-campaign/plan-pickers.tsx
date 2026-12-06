"use client";

import * as React from "react";
import { Popover, PopoverClose, PopoverContent, PopoverDescription, PopoverTitle, PopoverTrigger } from "@ui-sdk/react/popover";
import { Button } from "@ui-sdk/react/button";
import { Input } from "@ui-sdk/react/input";
import { useChannelSettingsSpec } from "@/hooks/use-channel-settings-spec";
import { OFFER_KINDS, offerGap, type PlanOffer } from "@/lib/api/campaign-plan";
import type { DraftChips } from "@/lib/campaign-chips";
import { SETTINGS_CHANNEL_ORDER, type SettingRow, type SettingsChannelKey } from "@/lib/channel-settings-spec";
import { cn } from "@/lib/utils";
import { AmountField, DayField } from "./sdk-controls";
import { ChoiceSelect, EditorField, INPUT_CLS, SMALL_BTN_CLS } from "./setting-editors/parts";
import type { LocationsValue } from "@/lib/channel-settings-spec";

const OFFER_WORDS: Record<(typeof OFFER_KINDS)[number], string> = { none: "No offer", percent: "Percent off", amount: "Amount off", free_delivery_over: "Free delivery over an order total" };

/** The offer as words and as kind, value and threshold. The words stay; the structure lets the api price the offer against the margin. */
export function OfferFields({ offer, text, currency, onChange }: { offer: PlanOffer | undefined; text: string; currency?: string; onChange: (next: { offer: PlanOffer | undefined; text: string }) => void }) {
  // What the person is typing. Only a complete offer is handed up; until then the last complete one stays saved.
  const [draft, setDraft] = React.useState<PlanOffer | undefined>(offer);
  const kind = draft?.kind ?? "none";
  const gap = offerGap(draft);
  const set = (patch: Partial<PlanOffer> & { kind?: PlanOffer["kind"] }) => {
    const k = patch.kind ?? kind;
    const next: PlanOffer = k === "none" ? { kind: "none" } : k === "free_delivery_over" ? { kind: k, threshold: "threshold" in patch ? patch.threshold : patch.kind ? undefined : draft?.threshold } : { kind: k, value: "value" in patch ? patch.value : patch.kind ? undefined : draft?.value };
    setDraft(next);
    if (offerGap(next) === undefined) onChange({ offer: next, text });
  };
  return (
    <div className="grid gap-3">
      <ChoiceSelect label="Offer kind" items={OFFER_KINDS.map((k) => ({ value: k, label: OFFER_WORDS[k] }))} value={kind} onChange={(v) => set({ kind: v as PlanOffer["kind"] })} />
      {(kind === "percent" || kind === "amount") && <AmountField label={kind === "percent" ? "Offer percent off" : `Offer amount off${currency ? ` (${currency})` : ""}`} value={draft?.value ?? null} min={0.01} step={0.01} max={kind === "percent" ? 90 : undefined} onChange={(v) => set({ value: v ?? undefined })} />}
      {kind === "free_delivery_over" && <AmountField label={`Offer order total for free delivery${currency ? ` (${currency})` : ""}`} value={draft?.threshold ?? null} min={0.01} step={0.01} onChange={(v) => set({ threshold: v ?? undefined })} />}
      {gap && <p data-slot="offer-gap" aria-live="polite" className="text-micro text-destructive">{gap}. Until then the last complete offer stays saved.</p>}
      <EditorField label="Offer in words">
        <Input value={text} placeholder="For example: free delivery over a set amount" className={INPUT_CLS} onValueChange={(v) => onChange({ offer, text: v })} />
      </EditorField>
    </div>
  );
}

// These two are the heavy pickers. Each loads only when its popover opens.
const LocationsEditor = React.lazy(async () => ({ default: (await import("./setting-editors/locations-editor")).LocationsEditor }));
const ProductPicker = React.lazy(async () => ({ default: (await import("./setting-editors/products-editor")).ProductPicker }));
const PICKER_FALLBACK = <div aria-hidden data-slot="picker-loading" className="h-24 w-full animate-pulse rounded-md bg-muted" />;

const CHIP_TRIGGER = "inline-flex items-center rounded-full border border-dashed px-2.5 py-0.5 text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring";
const POPUP = "z-50 w-80 max-w-[calc(100vw-2rem)] space-y-3 rounded-lg border bg-popover p-4 text-sm text-popover-foreground shadow-md";

function ChipPopover({ label, title, description, set, children }: { label: string; title: string; description: string; set: boolean; children: React.ReactNode }) {
  const [open, setOpen] = React.useState(false);
  return (
    <Popover open={open} onOpenChange={(o) => setOpen(o)}>
      <PopoverTrigger className={cn(CHIP_TRIGGER, set && "border-brand/40 bg-brand-soft text-brand-ink")}>{label}</PopoverTrigger>
      <PopoverContent className={POPUP}>
        <PopoverTitle className="font-display text-sm font-semibold">{title}</PopoverTitle>
        <PopoverDescription className="text-micro text-muted-foreground">{description}</PopoverDescription>
        {open && <React.Suspense fallback={PICKER_FALLBACK}>{children}</React.Suspense>}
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
          <DayField label="Starts" value={chips.startDate ?? ""} onChange={(v) => { if (!chips.endDate || v <= chips.endDate) patch({ startDate: v }); }} />
          <DayField label="Ends" value={chips.endDate ?? ""} min={chips.startDate} onChange={(v) => { if (!chips.startDate || v >= chips.startDate) patch({ endDate: v }); }} />
        </div>
        <p className="text-micro text-muted-foreground">An end before the start is refused.</p>
        <Button className={SMALL_BTN_CLS} onClick={() => patch({ startDate: undefined, endDate: undefined })}>Clear the dates</Button>
      </ChipPopover>
    </>
  );
}
