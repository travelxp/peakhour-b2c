import type { AudienceSet } from "@/lib/api/audiences";
import { attributeLabel, outcomeLine, audienceShape } from "@/lib/audience-library-rules";

/**
 * What the audience page says beyond its channels (Growth › Audiences › one audience): who they are with the parts the person changed, how it has
 * done, and what changed and when. Pure, so each sentence is a test.
 */

/** The attributes a person has corrected on this audience: the "You changed this" pill sits on these rows. */
export function changedAttributes(set: Pick<AudienceSet, "userEdits">): Set<string> {
  return new Set((set.userEdits ?? []).map((e) => e.attribute).filter((a): a is string => typeof a === "string"));
}

export interface WhoRow {
  attribute: string;
  label: string;
  value: string;
  changed: boolean;
}

/** "Job: HR, Admin", one row per thing the audience describes, in the order it describes them. */
export function whoRows(set: Pick<AudienceSet, "hypothesis" | "userEdits">): WhoRow[] {
  const changed = changedAttributes(set);
  return audienceShape(set).map((r) => ({ attribute: r.attribute, label: r.label, value: r.values.join(", "), changed: changed.has(r.attribute) }));
}

export interface LogLine {
  at: string;
  /** "10 Nov", or "" for a date the api did not give. */
  when: string;
  text: string;
}

const dayWords = (iso: string | undefined): string => {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
};

/**
 * Newest first: each correction (who, what, from, to), then when the audience was made. ★WHO IS "You" OR "A teammate": the api records the user
 * id and no name, and a name we cannot give is not guessed.
 */
export function changeLog(set: Pick<AudienceSet, "userEdits" | "source" | "status">, meId: string | undefined, madeAt?: string): LogLine[] {
  const lines: LogLine[] = (set.userEdits ?? []).map((e) => {
    const who = e.byUserId && meId && e.byUserId === meId ? "You" : "A teammate";
    const label = attributeLabel(e.attribute ?? "targeting").toLowerCase();
    const from = e.from ?? [];
    const to = e.to ?? [];
    const text =
      to.length === 0
        ? `${who} removed ${label}${from.length > 0 ? ` (${from.join(", ")})` : ""}`
        : from.length === 0
          ? `${who} added ${label}: ${to.join(", ")}`
          : `${who} changed ${label} from “${from.join(", ")}” to “${to.join(", ")}”`;
    return { at: e.at, when: dayWords(e.at), text };
  });
  lines.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  if (madeAt) lines.push({ at: madeAt, when: dayWords(madeAt), text: set.source === "imported" ? "Read from a campaign you ran" : set.source === "user_defined" ? "Made by you" : "Suggested by Peakhour" });
  return lines;
}

export interface DoneLine {
  key: string;
  icon: "result" | "warn" | "info";
  title: string;
  detail?: string;
}

/** "How it has done": the campaigns' own figures when it has run, else the plain "no campaign has used it yet"; the engine's objections beside it. */
export function doneLines(set: Pick<AudienceSet, "outcome" | "critique">): { lines: DoneLine[]; neverUsed: boolean } {
  const lines: DoneLine[] = [];
  const outcome = outcomeLine(set.outcome);
  if (outcome) lines.push({ key: "outcome", icon: "result", title: outcome, detail: "Copied from the campaigns that ran it, never measured here" });
  for (const [i, c] of (set.critique ?? []).entries()) lines.push({ key: `c${i}`, icon: c.severity === "warn" ? "warn" : "info", title: c.severity === "warn" ? "Careful" : "Worth knowing", detail: c.note });
  return { lines, neverUsed: !outcome };
}
