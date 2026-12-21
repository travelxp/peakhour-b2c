import type { AudienceSet } from "@/lib/api/audiences";

/**
 * "Use in a campaign" (GR2): an audience page links to New campaign with `?audience=<id>`. This is the pure half of reading it: which ids are worth
 * asking the api about, and what the page says about the set it got back. The api scopes `GET /v1/audiences/sets/:id` to the session's business,
 * so another business's id answers 404 and reaches `AUDIENCE_NOT_FOUND_NOTE`; the per-channel use is the api's (`loadPlanAudiences` skips a set a channel cannot use).
 */
export const AUDIENCE_ID = /^[a-f0-9]{24}$/i;

/** A usable id from the link, or undefined (absent, malformed, or a list: the first of a repeated parameter is not trusted). */
export function audienceIdFromParam(raw: string | null | undefined): string | undefined {
  return raw && AUDIENCE_ID.test(raw) ? raw : undefined;
}

export const AUDIENCE_NOT_FOUND_NOTE = "That audience is not in this business's library, so it was not added. You can pick another below.";
export const AUDIENCE_UNREADABLE_NOTE = "We could not read that audience just now, so it was not added.";

/** The channels that take a saved audience, by the api's name for them, and how the merchant knows them. */
const TAKES_SAVED: ReadonlyArray<readonly [string, string]> = [["meta", "Instagram and Facebook"], ["google_ads", "Google"], ["linkedin", "LinkedIn"]];

export type AudiencePreset =
  | { kind: "use"; id: string; name: string; /** Plain lines about the channels that will not use it. */ notes: string[] }
  | { kind: "ignore"; note: string };

const joinWords = (w: string[]): string => (w.length <= 1 ? (w[0] ?? "") : `${w.slice(0, -1).join(", ")} and ${w[w.length - 1]}`);

/** What to do with the set the api returned. `xConnected`: X takes no saved audience, which is only worth saying when X is in play. */
export function presetFromSet(set: Pick<AudienceSet, "id" | "name" | "status" | "channels">, xConnected = false): AudiencePreset {
  if (set.status === "discarded") return { kind: "ignore", note: `“${set.name}” was discarded, so it was not added. You can pick another below.` };
  if (set.status === "superseded") return { kind: "ignore", note: `“${set.name}” was replaced by a newer audience, so it was not added. You can pick another below.` };
  const have = new Set(set.channels.map((c) => c.platform));
  const missing = TAKES_SAVED.filter(([p]) => !have.has(p)).map(([, name]) => name);
  if (missing.length === TAKES_SAVED.length) return { kind: "ignore", note: `“${set.name}” has not been checked on any channel yet, so no ad could use it. Check it in Audiences, then use it here.` };
  const notes: string[] = [];
  if (missing.length) notes.push(`Not checked yet on ${joinWords(missing)}, so ${missing.length === 1 ? "that channel" : "those channels"} will not use it.`);
  if (xConnected) notes.push("X does not take saved audiences.");
  return { kind: "use", id: set.id, name: set.name, notes };
}

/** Whether a set can be offered in the Change list: a discarded or replaced one cannot be chosen. */
export const isChoosable = (s: Pick<AudienceSet, "status">): boolean => s.status !== "discarded" && s.status !== "superseded";
