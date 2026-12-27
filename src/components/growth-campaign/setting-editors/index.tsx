"use client";

import * as React from "react";
import type { AudiencesValue, DateRangeValue, KeywordsValue, LocationsValue, PickedValue, ScheduleValue, SettingRow, SettingType, SettingValue, SettingsChannelKey } from "@/lib/channel-settings-spec";
import type { EditorProps, PlacesLimits } from "./types";

export type { EditorProps, PlacesLimits } from "./types";
export { AGENT_CHANNEL, controlName } from "./parts";

/**
 * THE ONE PLACE A SETTING TYPE PICKS ITS EDITOR. A new type is added in three steps: the api's `SETTING_TYPES` and its zod value schema (channel-settings/values.ts),
 * the type and its value shape in `lib/channel-settings-spec.ts`, and one entry here (plus the type's case in `valueText`, lib/channel-setting-values.ts). The editor's
 * `onChange` hands back exactly the value shape the api validates.
 */
/** An editor takes its own value shape; the map hands every one the row's value, which the api has already validated against the row's type. */
function erase<V>(c: React.ComponentType<EditorProps<V>>): React.ComponentType<EditorProps<never>> {
  return c as unknown as React.ComponentType<EditorProps<never>>;
}

/** Each editor loads when a row of its type is first drawn, so a page with no such row never pays for it. */
function lazyEditor<V>(load: () => Promise<React.ComponentType<EditorProps<V>>>): React.ComponentType<EditorProps<never>> {
  return React.lazy(async () => ({ default: erase(await load()) }));
}

export const EDITOR_FOR_TYPE: Record<SettingType, React.ComponentType<EditorProps<never>>> = {
  enum: lazyEditor(async () => (await import("./enum-editor")).EnumEditor),
  multi_enum: lazyEditor(async () => (await import("./multi-enum-editor")).MultiEnumEditor),
  money: lazyEditor(async () => (await import("./number-editor")).MoneyEditor),
  number: lazyEditor(async () => (await import("./number-editor")).NumberEditor),
  toggle: lazyEditor(async () => (await import("./toggle-editor")).ToggleEditor),
  date: lazyEditor(async () => (await import("./date-editor")).DateEditor),
  daterange: lazyEditor(async () => (await import("./date-editor")).DateRangeEditor),
  text: lazyEditor(async () => (await import("./text-editor")).TextEditor),
  url: lazyEditor(async () => (await import("./url-editor")).UrlEditor),
  text_list: lazyEditor(async () => (await import("./text-list-editor")).TextListEditor),
  locations: lazyEditor(async () => (await import("./locations-editor")).LocationsEditor),
  audiences: lazyEditor(async () => (await import("./audiences-editor")).AudiencesEditor),
  keywords: lazyEditor(async () => (await import("./keywords-editor")).KeywordsEditor),
  products: lazyEditor(async () => (await import("./products-editor")).ProductsEditor),
  post: lazyEditor(async () => (await import("./post-editor")).PostEditor),
  form: lazyEditor(async () => (await import("./post-editor")).FormEditor),
  schedule: lazyEditor(async () => (await import("./schedule-editor")).ScheduleEditor),
};

const XFunding = lazyEditor(async () => (await import("./x-funding-editor")).XFundingEditor);

/** The size each editor will take, so the row does not jump when it loads. */
const FALLBACK_HEIGHT: Partial<Record<SettingType, string>> = { text: "h-14", url: "h-20", number: "h-14", locations: "h-28", keywords: "h-20", audiences: "h-20", products: "h-20", schedule: "h-28", daterange: "h-14", text_list: "h-20" };

export type { AudiencesValue, DateRangeValue, KeywordsValue, LocationsValue, PickedValue, ScheduleValue };

/**
 * The editor for a row. An editable row gets its type's editor. A `read_only` or `not_offered` row gets no control, only its reason in the channel's words:
 * a setting that cannot be changed is never drawn as one that can.
 */
export function SettingEditor({ row, channel, value, onChange, onClear, currency, disabled, places }: { places?: PlacesLimits; row: SettingRow; channel: SettingsChannelKey; value: SettingValue | undefined; onChange: (next: SettingValue) => void; /** Puts the setting back to what Peakhour starts at. */ onClear?: () => void; currency?: string; disabled?: boolean }) {
  if (row.availability !== "editable") {
    const text = row.reason ?? (row.availability === "not_offered" ? "The channel does not offer this for this campaign." : "Peakhour does not send this to the channel yet.");
    return <span data-slot="setting-reason" className="block text-sm text-muted-foreground">{text}</span>;
  }
  // X's funding source is chosen from the ad account's own payment methods, not typed.
  const Editor = channel === "x" && row.key === "funding" ? XFunding : EDITOR_FOR_TYPE[row.type];
  return (
    <React.Suspense fallback={<div aria-hidden data-slot="editor-loading" className={`${FALLBACK_HEIGHT[row.type] ?? "h-9"} w-full max-w-sm animate-pulse rounded-md bg-muted`} />}>
      <Editor row={row} channel={channel} value={value as never} onChange={onChange as (n: never) => void} onClear={onClear} currency={currency} disabled={disabled} places={places} />
    </React.Suspense>
  );
}
