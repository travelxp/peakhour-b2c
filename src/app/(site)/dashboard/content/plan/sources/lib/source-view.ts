import type { FetchFrequency, SourceStatus, SourceType, TrustedSource } from "../types";
import { isPausedForFetch, problemLine, sinceLabel } from "./fetch-issue";

/**
 * What the Sources page says about a source, in one place and with no React, so each sentence is tested.
 * Plain words only: no "fetch", "trust score" or "status" reach the merchant.
 */

export type SourceFilter = "use" | "suggested" | "paused" | "turned_down";

export const FILTERS: { key: SourceFilter; label: string; status: SourceStatus }[] = [
  { key: "use", label: "In use", status: "active" },
  { key: "suggested", label: "Suggested", status: "suggested" },
  { key: "paused", label: "Paused", status: "inactive" },
  { key: "turned_down", label: "Turned down", status: "rejected" },
];

export function parseFilter(v: string | null | undefined): SourceFilter {
  return FILTERS.find((f) => f.key === v)?.key ?? "use";
}

export function bucketOf(rows: TrustedSource[]): Record<SourceFilter, TrustedSource[]> {
  const out: Record<SourceFilter, TrustedSource[]> = { use: [], suggested: [], paused: [], turned_down: [] };
  for (const r of rows) {
    const f = FILTERS.find((x) => x.status === r.status);
    if (f) out[f.key].push(r);
  }
  return out;
}

/** The search box matches a name or an address, ignoring case and spaces at the ends. */
export function matchesQuery(r: Pick<TrustedSource, "displayName" | "identifier">, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return r.displayName.toLowerCase().includes(q) || r.identifier.toLowerCase().includes(q);
}

export const roleOf = (r: Pick<TrustedSource, "role" | "type">): "news" | "own" => r.role ?? (r.type === "rss" ? "news" : "own");
/**
 * Kinds Peakhour has no reader for today (the api's `readable` is the truth for a stored source; this mirrors it for a line not yet added, so the add box can warn first).
 * When a reader is built, the api's fetcher table changes and this list loses the kind.
 */
export const UNREADABLE_TYPES: ReadonlySet<SourceType> = new Set<SourceType>(["instagram_handle", "youtube_channel", "newsletter", "podcast", "uploaded_doc"]);

/** False only when the api says Peakhour has no reader for this kind of source (an older api says nothing: read as readable). */
export const isReadable = (r: Pick<TrustedSource, "readable">): boolean => r.readable !== false;

export function frequencyWords(f: FetchFrequency): string {
  return f === "hourly" ? "every hour" : f === "daily" ? "every day" : f === "weekly" ? "every week" : "only when asked";
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "2 hours ago", "yesterday", "3 days ago", then the date. */
export function agoWords(iso: string | undefined, now: Date): string | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return null;
  const minutes = Math.max(0, Math.round((now.getTime() - t) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${plural(minutes, "minute", "minutes")} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${plural(hours, "hour", "hours")} ago`;
  const days = Math.round(minutes / 1440);
  if (days < 2) return "yesterday";
  if (days < 7) return `${days} days ago`;
  return `on ${new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(new Date(iso).getUTCFullYear() === now.getUTCFullYear() ? {} : { year: "numeric" }), timeZone: "UTC" })}`;
}

export function usedWords(n: number | undefined): string {
  const c = n ?? 0;
  return c <= 0 ? "not used yet" : c === 1 ? "used once" : `used ${c} times`;
}

const KIND_WORDS: Partial<Record<SourceType, string>> = {
  instagram_handle: "Instagram accounts",
  youtube_channel: "YouTube channels",
  newsletter: "newsletters",
  podcast: "podcasts",
  uploaded_doc: "files",
};

/** Where it is, in the words the page uses: an address, a handle, "YouTube channel" or "Your file". */
export function whereWords(r: Pick<TrustedSource, "type" | "identifier">): string {
  if (r.type === "youtube_channel") return "YouTube channel";
  if (r.type === "uploaded_doc") return "Your file";
  return r.identifier.replace(/^https?:\/\//i, "").replace(/\/$/, "");
}

/** The one grey line under a source's name. A source we cannot read says so instead of claiming it was read. */
export function metaLine(r: TrustedSource, now: Date): string {
  const parts = [whereWords(r)];
  if (!isReadable(r)) {
    parts.push(`Peakhour can't read ${KIND_WORDS[r.type] ?? "this kind of source"} yet`);
  } else if (r.status === "active" || r.status === "inactive") {
    const when = agoWords(r.lastSuccessfulFetchAt ?? r.lastFetchedAt, now);
    parts.push(when ? `read ${when}` : "not read yet");
    parts.push(frequencyWords(r.fetchFrequency));
  }
  if (r.status === "active" || r.status === "inactive") parts.push(usedWords(r.usageCount));
  return parts.join(" · ");
}

export type SourceTone = "ok" | "high" | "crit" | "med" | "info";

export function stateOf(r: TrustedSource): { tone: SourceTone; label: string } {
  if (r.status === "rejected") return { tone: "med", label: "Turned down" };
  if (r.status === "suggested") return { tone: "info", label: "Suggested" };
  if (isPausedForFetch(r)) return { tone: "crit", label: "Stopped working" };
  if (r.status === "inactive") return { tone: "med", label: "Paused" };
  if (!isReadable(r)) return { tone: "med", label: "Not read yet" };
  if (r.fetchIssue) return { tone: "high", label: "Having trouble" };
  return { tone: "ok", label: "Working" };
}

export function matchWords(trust: number): { label: string; tone: "ok" | "med" } {
  return trust >= 0.7 ? { label: "Strong match", tone: "ok" } : trust >= 0.55 ? { label: "Fair match", tone: "med" } : { label: "Possible match", tone: "med" };
}

/** A source with a problem: paused because we could not reach it, or still on but with an open issue. */
export const isBroken = (r: TrustedSource): boolean => isPausedForFetch(r) || (r.status === "active" && isReadable(r) && Boolean(r.fetchIssue));

export interface BrokenCard {
  source: TrustedSource;
  title: string;
  text: string;
  /** What the fix is, if Peakhour found one: shown on the primary button. */
  fix: { value: string } | null;
  paused: boolean;
}

function fixWords(r: TrustedSource): string {
  const fix = r.fetchIssue?.suggestedFix;
  if (!fix) return "";
  return fix.kind === "replace_handle" ? `The account moved to ${fix.value.startsWith("@") ? fix.value : `@${fix.value}`}.` : `The site moved to a new address: ${fix.value.replace(/^https?:\/\//i, "")}`;
}

/** The Needs you rows: broken sources first (oldest problem first), then suggestions (best match first). */
export function needsYou(rows: TrustedSource[], now: Date): { broken: BrokenCard[]; suggested: TrustedSource[] } {
  const broken = rows
    .filter(isBroken)
    .sort((a, b) => Date.parse(a.fetchIssue?.firstSeenAt ?? "") - Date.parse(b.fetchIssue?.firstSeenAt ?? "") || a.displayName.localeCompare(b.displayName))
    .map((source): BrokenCard => {
      const paused = isPausedForFetch(source);
      const since = sinceLabel(source.fetchIssue?.firstSeenAt, now);
      const lead = paused
        ? `We couldn't reach it${since ? ` ${since}` : ""}, so we paused it.`
        : source.fetchIssue
          ? `${problemLine(source.fetchIssue, now)}.`
          : "";
      const fix = source.fetchIssue?.suggestedFix?.value ? { value: source.fetchIssue.suggestedFix.value } : null;
      return {
        source,
        title: paused ? `${source.displayName} has stopped working` : `${source.displayName} is having trouble`,
        text: [lead, fixWords(source)].filter(Boolean).join(" "),
        fix,
        paused,
      };
    });
  const suggested = rows.filter((r) => r.status === "suggested").sort((a, b) => b.trustScore - a.trustScore || a.displayName.localeCompare(b.displayName));
  return { broken, suggested };
}

/** The bars: the sources the drafts used most, and the totals under them. */
export function usedMost(rows: TrustedSource[], limit = 5): { bars: { id: string; name: string; n: number; pct: number }[]; total: number } {
  const used = rows.filter((r) => (r.status === "active" || r.status === "inactive") && (r.usageCount ?? 0) > 0);
  const sorted = [...used].sort((a, b) => (b.usageCount ?? 0) - (a.usageCount ?? 0) || a.displayName.localeCompare(b.displayName)).slice(0, limit);
  const max = sorted[0]?.usageCount ?? 0;
  return {
    bars: sorted.map((r) => ({ id: r._id, name: r.displayName, n: r.usageCount ?? 0, pct: max > 0 ? Math.max(4, Math.round(((r.usageCount ?? 0) / max) * 100)) : 0 })),
    total: used.reduce((sum, r) => sum + (r.usageCount ?? 0), 0),
  };
}
