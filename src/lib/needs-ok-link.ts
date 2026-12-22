import { CONTENT_NEEDS_OK } from "@/lib/content-nav";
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
