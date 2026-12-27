import { scheduler } from "@/lib/scheduler/client";
import { within } from "@/lib/wp-publish";

const DAY = 86_400_000;
/** ★How far the look goes: posts timed from the day before the draft was made to a year ahead, at most 2,000 of them. */
export const SENT_LOOK_BACK_DAYS = 90;
export const SENT_LOOK_AHEAD_DAYS = 366;
export const SENT_PAGES = 10;
/** One limit for the whole look: the other channels of a press wait for it. */
export const SENT_LIMIT_MS = 15_000;

/** When the draft was made, from its id. Undefined when the id does not say. */
const madeAt = (draftId: string): number | undefined => (/^[0-9a-f]{24}$/i.test(draftId) ? parseInt(draftId.slice(0, 8), 16) * 1000 : undefined);

async function look(draftId: string, failedItemId: string | null | undefined, now: number, until: number): Promise<"found" | "none" | "unread"> {
  const made = madeAt(draftId);
  const from = new Date(made === undefined ? now - SENT_LOOK_BACK_DAYS * DAY : made - DAY);
  const to = new Date(now + SENT_LOOK_AHEAD_DAYS * DAY);
  // ★A post already KNOWN to have failed is not a doubt, nor is anything made before it. A post made after it still is: its reply may be the one that was lost.
  const failedPlan = failedItemId
    ? await scheduler.getItem(failedItemId).then(
        ({ item }) => (item.status === "failed" || item.status === "cancelled" || item.status === "skipped" ? item.planId : undefined),
        () => undefined,
      )
    : undefined;
  let failedAt: string | undefined;
  const live: string[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < SENT_PAGES && Date.now() < until; page++) {
    const r = await scheduler.listPlans({ from, to, limit: 200, ...(cursor ? { cursor } : {}) });
    for (const p of r.plans) {
      if (failedPlan && p._id === failedPlan) failedAt = p.createdAt;
      else if (p.source.sourceRef === draftId && p.status !== "cancelled" && p.status !== "failed_all" && p.channels.some((c) => c.channel === "wordpress")) live.push(p.createdAt);
    }
    if (!failedPlan && live.length > 0) return "found";
    if (!r.nextCursor) return live.some((at) => !failedAt || at > failedAt) ? "found" : "none";
    cursor = r.nextCursor;
  }
  return "unread";
}

/**
 * Whether the calendar already holds a live WordPress post of this draft: what a lost reply leaves behind when this tab has no record of it (closed, another tab or device). A cancelled
 * or wholly failed plan does not count. `failedItemId`: the calendar item the version is marked failed with. "unread": it could not be read to the end, in time.
 */
export async function wordpressSent(draftId: string, failedItemId?: string | null, now = Date.now()): Promise<"found" | "none" | "unread"> {
  try {
    return await within(look(draftId, failedItemId, now, Date.now() + SENT_LIMIT_MS), SENT_LIMIT_MS);
  } catch {
    return "unread";
  }
}
