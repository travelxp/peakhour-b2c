import { fmtNum } from "@/lib/number-format";
import Link from "next/link";
import { ChannelLogo, ChannelLogoStack } from "@/components/console/channel-logo";
import { StatusPill } from "@/components/console/status-pill";
import type { AudienceChannel, AudienceSet } from "@/lib/api/audiences";
import { REACH_FORMAT, originLabel, reachReading } from "@/lib/audience-library-rules";

/** The platform keys the api resolves audiences for, mapped to the columns the table shows. */
export const MATRIX_COLUMNS: ReadonlyArray<{ key: string; label: string; logos: string[]; platforms: string[] }> = [
  { key: "meta", label: "Instagram, Facebook", logos: ["instagram", "facebook"], platforms: ["meta", "facebook", "instagram"] },
  { key: "google", label: "Google", logos: ["google_search"], platforms: ["google", "google_ads"] },
  { key: "linkedin", label: "LinkedIn", logos: ["linkedin"], platforms: ["linkedin"] },
  { key: "x", label: "X", logos: ["x"], platforms: ["x"] },
];

/** One cell: the size the channel reported, or the plain reason there is none. Never a zero, never blank. */
export function matrixCell(set: Pick<AudienceSet, "channels">, platforms: readonly string[]): { text: string; tone: "ok" | "med" | "high" } {
  const entry: AudienceChannel | undefined = set.channels.find((c) => platforms.includes(c.platform));
  if (!entry) return { text: "Not asked yet", tone: "med" };
  const r = reachReading(entry);
  if (r.kind === "counted" && typeof entry.reachValue === "number") return { text: entry.stale ? `${REACH_FORMAT.format(entry.reachValue)} · out of date` : REACH_FORMAT.format(entry.reachValue), tone: entry.stale ? "high" : "ok" };
  return { text: r.text, tone: "med" };
}

/** Cost per result when the audience has both spend and conversions, in the currency it was spent in. */
export function costPerResult(set: Pick<AudienceSet, "outcome">): string | null {
  const o = set.outcome;
  if (!o || typeof o.spend !== "number" || !o.currency || !o.conversions || o.conversions <= 0) return null;
  try {
    return `${fmtNum(o.spend / o.conversions, { style: "currency", currency: o.currency, maximumFractionDigits: 2 })} / result`;
  } catch {
    return null;
  }
}

export function usedIn(set: Pick<AudienceSet, "outcome" | "status">): string {
  const n = set.outcome?.campaignIds.length ?? 0;
  if (n > 0) return `${n} ${n === 1 ? "campaign" : "campaigns"}`;
  return set.status === "applied" ? "On a campaign" : "Not used";
}

/**
 * "On each channel", read-only: per channel whether Peakhour has worked out this audience there and how big it is, and whether it was pushed.
 * ★Nothing here is pushed from a library: an audience is only created on a channel when a campaign that uses it starts, so the library says
 * "not created on the channel yet" until the audience is on a campaign, and never claims more (the api keeps no per-channel record of a push).
 * ★An applied audience therefore never NAMES a channel as the one it is in use on: "On a campaign (channel not recorded)". A channel is named only if the api says so (it does not today).
 */
export function channelPanel(set: Pick<AudienceSet, "channels" | "status">): Array<{ key: string; label: string; built: string; pushed: string }> {
  return MATRIX_COLUMNS.map((c) => {
    const entry = set.channels.find((x) => c.platforms.includes(x.platform));
    const cell = matrixCell(set, c.platforms);
    return {
      key: c.key,
      label: c.label,
      built: entry ? `Built for this channel · ${cell.text}` : "Not worked out for this channel yet",
      pushed: !entry ? "Not on the channel" : set.status === "applied" ? "On a campaign (channel not recorded)" : "Not created on the channel yet: it is made there when a campaign that uses it starts",
    };
  });
}

/** Audiences by channel (T2 table): what each channel reported for each audience. */
export function AudienceMatrix({ sets, muted }: { sets: AudienceSet[]; muted?: boolean }) {
  return (
    <div className={muted ? "overflow-x-auto rounded-lg border bg-card opacity-70" : "overflow-x-auto rounded-lg border bg-card"}>
      <table className="w-full text-sm">
        <caption className="sr-only">Audiences, with the size each channel reported</caption>
        <thead>
          <tr className="border-b text-left text-muted-foreground">
            <th scope="col" className="px-3 py-2 font-medium">Audience</th>
            <th scope="col" className="px-3 py-2 font-medium">Built from</th>
            {MATRIX_COLUMNS.map((c) => (
              <th key={c.key} scope="col" className="px-3 py-2 text-right font-medium">
                <span className="inline-flex items-center justify-end gap-1.5">{c.logos.length > 1 ? <ChannelLogoStack channels={c.logos} size={14} /> : <ChannelLogo channel={c.logos[0]!} showName={false} size={14} />}{c.label}</span>
              </th>
            ))}
            <th scope="col" className="px-3 py-2 font-medium">Used in</th>
            <th scope="col" className="px-3 py-2 text-right font-medium">Cost per result</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {sets.map((s) => (
            <tr key={s.id} className="align-top">
              <th scope="row" className="min-w-56 px-3 py-2 text-left font-normal">
                <Link href={`/dashboard/growth/campaigns/audiences/${s.id}`} className="font-semibold underline-offset-2 hover:underline">{s.name}</Link>
                {s.status === "discarded" && <> <StatusPill tone="med">Discarded</StatusPill></>}
                {s.description && <span className="block text-muted-foreground">{s.description}</span>}
                <details className="mt-1 text-sm font-normal">
                  <summary className="cursor-pointer text-muted-foreground">On each channel</summary>
                  <ul className="mt-1 space-y-1">
                    {channelPanel(s).map((p) => (
                      <li key={p.key}><span className="font-medium">{p.label}</span> · {p.built}<span className="block text-muted-foreground">{p.pushed}</span></li>
                    ))}
                  </ul>
                </details>
              </th>
              <td className="px-3 py-2">{originLabel(s.source)}</td>
              {MATRIX_COLUMNS.map((c) => {
                const cell = matrixCell(s, c.platforms);
                return <td key={c.key} className={cell.tone === "ok" ? "px-3 py-2 text-right tabular-nums" : "px-3 py-2 text-right text-muted-foreground"}>{cell.text}</td>;
              })}
              <td className="px-3 py-2">{usedIn(s)}</td>
              <td className="px-3 py-2 text-right text-muted-foreground">{costPerResult(s) ?? "Not available"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
