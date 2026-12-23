import type { ChannelSpec } from "@/lib/channel-settings-spec";

/** "2026-12-23" as "23 Dec 2026". The day is a date, not a moment, so no time zone moves it. */
export function checkedDay(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? day : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/**
 * Where a channel's settings were last checked: the api version and the day a person read the channel's docs (kept in the database per channel and version, so a channel's change
 * reaches this page with no release). Nothing is drawn when the api sent no version: a made-up date would claim a check nobody made.
 */
export function SpecChecked({ spec }: { spec: Pick<ChannelSpec, "apiVersion" | "docsUrl" | "checkedAt" | "readFrom"> }) {
  if (!spec.apiVersion || !spec.checkedAt) return null;
  return (
    <p data-slot="spec-checked" className="text-micro text-muted-foreground">
      Checked against {spec.apiVersion} on {checkedDay(spec.checkedAt)}
      {spec.readFrom === "secondary" && <> · read from secondary sources: the channel&rsquo;s own docs page could not be read</>}
      {spec.docsUrl && <> · <a className="underline" href={spec.docsUrl} target="_blank" rel="noreferrer noopener">the channel&rsquo;s docs</a></>}
    </p>
  );
}
