"use client";

import * as React from "react";
import type { AudiencesValue, DateRangeValue, KeywordsValue, LocationsValue, PickedValue, ScheduleValue, SettingRow, SettingType, SettingValue, SettingsChannelKey } from "@/lib/channel-settings-spec";
import { AudiencesEditor } from "./audiences-editor";
import { DateEditor, DateRangeEditor } from "./date-editor";
import { EnumEditor } from "./enum-editor";
import { KeywordsEditor } from "./keywords-editor";
import { LocationsEditor } from "./locations-editor";
import { MultiEnumEditor } from "./multi-enum-editor";
import { MoneyEditor, NumberEditor } from "./number-editor";
import { FormEditor, PostEditor } from "./post-editor";
import { ProductsEditor } from "./products-editor";
import { ScheduleEditor } from "./schedule-editor";
import { TextEditor } from "./text-editor";
import { UrlEditor } from "./url-editor";
import { TextListEditor } from "./text-list-editor";
import { ToggleEditor } from "./toggle-editor";
import type { EditorProps } from "./types";

export type { EditorProps } from "./types";
export { ProductPicker } from "./products-editor";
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

export const EDITOR_FOR_TYPE: Record<SettingType, React.ComponentType<EditorProps<never>>> = {
  enum: erase(EnumEditor),
  multi_enum: erase(MultiEnumEditor),
  money: erase(MoneyEditor),
  number: erase(NumberEditor),
  toggle: erase(ToggleEditor),
  date: erase(DateEditor),
  daterange: erase(DateRangeEditor),
  text: erase(TextEditor),
  url: erase(UrlEditor),
  text_list: erase(TextListEditor),
  locations: erase(LocationsEditor),
  audiences: erase(AudiencesEditor),
  keywords: erase(KeywordsEditor),
  products: erase(ProductsEditor),
  post: erase(PostEditor),
  form: erase(FormEditor),
  schedule: erase(ScheduleEditor),
};

export type { AudiencesValue, DateRangeValue, KeywordsValue, LocationsValue, PickedValue, ScheduleValue };

/**
 * The editor for a row. An editable row gets its type's editor. A `read_only` or `not_offered` row gets no control, only its reason in the channel's words:
 * a setting that cannot be changed is never drawn as one that can.
 */
export function SettingEditor({ row, channel, value, onChange, currency, disabled }: { row: SettingRow; channel: SettingsChannelKey; value: SettingValue | undefined; onChange: (next: SettingValue) => void; currency?: string; disabled?: boolean }) {
  if (row.availability !== "editable") {
    const text = row.reason ?? (row.availability === "not_offered" ? "The channel does not offer this for this campaign." : "Peakhour does not send this to the channel yet.");
    return <span data-slot="setting-reason" className="block text-sm text-muted-foreground">{text}</span>;
  }
  const Editor = EDITOR_FOR_TYPE[row.type];
  return <Editor row={row} channel={channel} value={value as never} onChange={onChange as (n: never) => void} currency={currency} disabled={disabled} />;
}
