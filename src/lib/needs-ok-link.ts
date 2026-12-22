import { CONTENT_CALENDAR, CONTENT_NEEDS_OK, CONTENT_RESULTS } from "@/lib/content-nav";
import type { NeedsOkKind } from "@/hooks/use-needs-ok";

/**
 * The one builder for a link into Needs your OK. A row is keyed `<kind>:<id>` and read from `?item=`.
 * Keep in step with the api's src/v1/services/content/needs-ok-link.ts.
 */
export const needsOkLink = (kind: NeedsOkKind, id: string): string => `${CONTENT_NEEDS_OK}?item=${encodeURIComponent(`${kind}:${id}`)}`;

/** Old link forms: `repurposed:<id>` is a batch. Anything else is returned as given. */
export function needsOkItemFromOld(key: string): string {
  return key.startsWith("repurposed:") ? `batch:${key.slice("repurposed:".length)}` : key;
}

/**
 * Where an old `/dashboard/content/repurposed/<id>` link goes, by where the batch stands (soc_social_posts.status): Needs your OK ONLY while it waits for an OK,
 * the Calendar once approved, Results once published. A batch that was discarded or expired is no longer in Needs your OK, which says so.
 */
export function repurposedDestination(status: string, id: string): string {
  return status === "published" ? CONTENT_RESULTS : status === "approved" ? CONTENT_CALENDAR : needsOkLink("batch", id);
}
