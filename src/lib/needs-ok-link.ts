import { CONTENT_CALENDAR, CONTENT_CREATE, CONTENT_NEEDS_OK, CONTENT_RESULTS } from "@/lib/content-nav";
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

/** What an old repurposed link comes to: a page to go to, or a plain statement that the post is no longer anywhere to open (with what happened to it). */
export type RepurposedDestination = { href: string } | { gone: { title: string; text: string } };

/**
 * Where an old `/dashboard/content/repurposed/<id>` link goes, by where the batch stands (soc_social_posts.status). Needs your OK ONLY while it waits for an OK (`pending_approval`);
 * the Calendar once approved or scheduled, Results once published, Create while it is a Create draft. A failed one goes to where a retry is offered (Create for a Create batch, else the Calendar).
 * A skipped, discarded or expired one is not open anywhere: say what happened. A status this does not know is also said, never guessed at.
 */
export function repurposedDestination(status: string, id: string, isCreateBatch = false): RepurposedDestination {
  const create = `${CONTENT_CREATE}?batch=${encodeURIComponent(id)}`;
  switch (status) {
    case "pending_approval":
      return { href: needsOkLink("batch", id) };
    case "approved":
    case "scheduled":
      return { href: CONTENT_CALENDAR };
    case "published":
      return { href: CONTENT_RESULTS };
    case "draft":
      return { href: create };
    case "failed":
      return { href: isCreateBatch ? create : CONTENT_CALENDAR };
    case "skipped":
      return { gone: { title: "This post was skipped", text: "It was skipped, so there is nothing to open. Posts that are waiting for you are in Needs your OK." } };
    case "discarded":
      return { gone: { title: "This post was discarded", text: "It was discarded, so there is nothing to open. Posts that are waiting for you are in Needs your OK." } };
    case "expired":
      return { gone: { title: "This post ran out of time", text: "Its approval window closed before it was approved, so there is nothing to open. Posts that are waiting for you are in Needs your OK." } };
    default:
      return { gone: { title: "This post is not open anywhere", text: "Peakhour cannot say where this post is dealt with now. Posts that are waiting for you are in Needs your OK." } };
  }
}
