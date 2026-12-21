import type { AudienceSet } from "@/lib/api/audiences";

/**
 * "Use in a campaign" (GR2): an audience page links to New campaign with `?audience=<id>`. This is the pure half of reading it: which ids are worth
 * asking the api about, and what the page says about the set it got back. The api scopes `GET /v1/audiences/sets/:id` to the session's business,
 * so another business's id answers 404 and reaches `AUDIENCE_NOT_FOUND_NOTE`; the per-channel use is the api's (`loadPlanAudiences` skips a set a channel cannot use).
 */
export const AUDIENCE_ID = /^[a-f0-9]{24}$/i;

/** The one id in the link, or undefined (absent, malformed, or repeated: with more than one value there is no telling which was meant). */
export function audienceIdFromParams(all: readonly string[] | null | undefined): string | undefined {
  return all && all.length === 1 && AUDIENCE_ID.test(all[0]!) ? all[0] : undefined;
}

export const AUDIENCE_NOT_FOUND_NOTE = "That audience is not in this business's library, so it was not added. You can pick another below.";
export const AUDIENCE_UNREADABLE_NOTE = "We could not read that audience just now, so it was not added.";
export const AUDIENCE_BAD_LINK_NOTE = "That link did not name one audience, so none was added.";

/** The channels that take a saved audience: the api's name, the settings channel it is connected as, and how the merchant knows it. */
const TAKES_SAVED: ReadonlyArray<readonly [string, string, string]> = [["meta", "meta", "Instagram and Facebook"], ["google_ads", "google", "Google"], ["linkedin", "linkedin", "LinkedIn"]];

export type AudiencePreset =
  | { kind: "use"; id: string; name: string; /** Plain lines about the channels that will not use it. */ notes: string[] }
  | { kind: "ignore"; note: string };

const joinWords = (w: string[]): string => (w.length <= 1 ? (w[0] ?? "") : `${w.slice(0, -1).join(", ")} and ${w[w.length - 1]}`);

/**
 * What to do with the set the api returned. `connected`: the settings channels that are connected; only those are worth a note, and a set is
 * unusable when none of them has a resolution. Omitted (the audience page, before any plan), every channel counts. X and TikTok take no saved audience.
 */
export function presetFromSet(set: Pick<AudienceSet, "id" | "name" | "status" | "channels">, connected?: readonly string[]): AudiencePreset {
  if (set.status === "discarded") return { kind: "ignore", note: `“${set.name}” was discarded, so it was not added. You can pick another below.` };
  if (set.status === "superseded") return { kind: "ignore", note: `“${set.name}” was replaced by a newer audience, so it was not added. You can pick another below.` };
  const have = new Set(set.channels.map((c) => c.platform));
  const relevant = TAKES_SAVED.filter(([, key]) => !connected || connected.includes(key));
  if (connected && relevant.length === 0) return { kind: "ignore", note: "None of your connected channels takes saved audiences, so it was not added." };
  const missing = relevant.filter(([p]) => !have.has(p)).map(([, , name]) => name);
  if (relevant.length > 0 && missing.length === relevant.length) return { kind: "ignore", note: `“${set.name}” has not been checked on ${connected ? "a channel you have connected" : "any channel"} yet, so no ad could use it. Check it in Audiences, then use it here.` };
  const notes: string[] = [];
  if (missing.length) notes.push(`Not checked yet on ${joinWords(missing)}, so ${missing.length === 1 ? "that channel" : "those channels"} will not use it.`);
  if (connected?.includes("x")) notes.push("X does not take saved audiences.");
  if (connected?.includes("tiktok")) notes.push("TikTok does not take saved audiences.");
  return { kind: "use", id: set.id, name: set.name, notes };
}

/** Whether a set can be offered in the Change list: a discarded or replaced one cannot be chosen. */
export const isChoosable = (s: Pick<AudienceSet, "status">): boolean => s.status !== "discarded" && s.status !== "superseded";
