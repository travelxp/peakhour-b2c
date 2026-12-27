"use client";

import * as React from "react";
import { CheckIcon, ChevronDownIcon, XIcon } from "lucide-react";
import { Field, FieldDescription, FieldLabel } from "@ui-sdk/react/field";
import { Select, SelectContent, SelectItem, SelectItemIndicator, SelectTrigger, SelectValue } from "@ui-sdk/react/select";
import { Button } from "@ui-sdk/react/button";
import type { SettingRow, SettingsChannelKey } from "@/lib/channel-settings-spec";

/** The name an agent and a screen reader know a channel's controls by. */
export const AGENT_CHANNEL: Record<SettingsChannelKey, string> = { meta: "Meta", google: "Google", linkedin: "LinkedIn", x: "X", tiktok: "TikTok" };

/**
 * A control's accessible name: the channel, then the setting ("Meta budget", "Google locations"). A second control of one setting names itself
 * `<channel> <what> for <setting>` ("Google radius for locations"), so no name is a part of another.
 */
export function controlName(channel: SettingsChannelKey, row: Pick<SettingRow, "label">, what?: string): string {
  const setting = row.label.toLowerCase();
  return what ? `${AGENT_CHANNEL[channel]} ${what} for ${setting}` : `${AGENT_CHANNEL[channel]} ${setting}`;
}

export const TRIGGER_CLS = "flex h-8 w-full min-w-40 max-w-sm items-center justify-between gap-2 rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring data-[disabled]:opacity-50 data-[placeholder]:text-muted-foreground";
export const POPUP_CLS = "z-50 max-h-(--available-height) min-w-(--anchor-width) overflow-auto rounded-md border bg-popover p-1 text-sm text-popover-foreground shadow-md";
export const ITEM_CLS = "flex cursor-default items-center justify-between gap-3 rounded-sm px-2 py-1.5 outline-none data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground data-[disabled]:opacity-50";
export const INPUT_CLS = "h-8 w-full max-w-sm rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring data-[disabled]:opacity-50";
export const CHIP_CLS = "inline-flex items-center gap-1 rounded-full border bg-muted px-2 py-0.5 text-micro";
export const SMALL_BTN_CLS = "inline-flex h-8 items-center justify-center rounded-md border bg-background px-3 text-sm font-medium outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring data-[disabled]:opacity-50";
export const ICON_BTN_CLS = "inline-flex size-5 items-center justify-center rounded-full outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring";

/** A field whose label is read by agents and screen readers but not repeated on screen (the row's own label is already there). */
export function EditorField({ label, hint, children, className }: { label: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <Field className={className ?? "grid gap-1"}>
      <FieldLabel className="sr-only">{label}</FieldLabel>
      {children}
      {hint ? <FieldDescription className="text-micro text-muted-foreground">{hint}</FieldDescription> : null}
    </Field>
  );
}

export interface Choice { value: string; label: string; note?: string }

/** One or several values from a short list. */
export function ChoiceSelect(props: { label: string; items: Choice[]; value: string | null; onChange: (v: string) => void; placeholder?: string; disabled?: boolean }): React.ReactElement;
export function ChoiceSelect(props: { label: string; items: Choice[]; multiple: true; value: string[]; onChange: (v: string[]) => void; placeholder?: string; disabled?: boolean }): React.ReactElement;
export function ChoiceSelect(props: { label: string; items: Choice[]; multiple?: true; value: string | string[] | null; onChange: (v: never) => void; placeholder?: string; disabled?: boolean }): React.ReactElement {
  const { label, items, placeholder, disabled } = props;
  const list = items.map((i) => ({ value: i.value, label: i.label }));
  const body = (
    <>
      <SelectTrigger className={TRIGGER_CLS}>
        <SelectValue />
        <ChevronDownIcon aria-hidden="true" className="size-4 shrink-0 opacity-60" />
      </SelectTrigger>
      <SelectContent className={POPUP_CLS}>
        {items.map((i) => (
          <SelectItem key={i.value} value={i.value} className={ITEM_CLS}>
            <span>{i.label}{i.note ? <span className="block text-micro text-muted-foreground">{i.note}</span> : null}</span>
            <SelectItemIndicator><CheckIcon aria-hidden="true" className="size-4" /></SelectItemIndicator>
          </SelectItem>
        ))}
      </SelectContent>
    </>
  );
  return (
    <EditorField label={label}>
      {props.multiple ? (
        <Select items={list} multiple value={props.value as string[]} placeholder={placeholder ?? "None"} disabled={disabled} onValueChange={(v) => props.onChange(v as never)}>{body}</Select>
      ) : (
        <Select items={list} value={props.value as string | null} placeholder={placeholder ?? "Choose"} disabled={disabled} onValueChange={(v) => { if (typeof v === "string") props.onChange(v as never); }}>{body}</Select>
      )}
    </EditorField>
  );
}

/** A chip with a remove button. */
export function RemovableChip({ children, removeLabel, onRemove, disabled }: { children: React.ReactNode; removeLabel: string; onRemove: () => void; disabled?: boolean }) {
  return (
    <span className={CHIP_CLS}>
      {children}
      <Button aria-label={removeLabel} className={ICON_BTN_CLS} disabled={disabled} onClick={onRemove}><XIcon aria-hidden="true" className="size-3" /></Button>
    </span>
  );
}
