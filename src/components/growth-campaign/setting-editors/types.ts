import type { SettingRow, SettingsChannelKey } from "@/lib/channel-settings-spec";

/** What every editor gets. `value` is the plan's own value (undefined until the merchant sets one); an editor shows `row.default` when it has none. */
export interface EditorProps<V> {
  row: SettingRow;
  channel: SettingsChannelKey;
  value: V | undefined;
  onChange: (next: V) => void;
  /** Takes the plan's own value away, so the setting is back at what Peakhour starts at. Offered only where the editor has an explicit clear. */
  onClear?: () => void;
  /** The plan's currency, for money rows. */
  currency?: string;
  disabled?: boolean;
  /** Places only: what the channel cannot do with a place, each with the one-line reason shown in its place ("Radius works for Search only"). */
  places?: PlacesLimits;
}

export interface PlacesLimits {
  /** No radius and no dropped pin; the one-line reason, shown above the places. */
  noRadius?: string;
  /** No place left out (the reason is the one above). */
  noExclude?: boolean;
}
