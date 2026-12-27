import { scheduler } from "@/lib/scheduler/client";
import { SITE_READ_LIMIT_MS, within } from "@/lib/wp-publish";

const DAY = 86_400_000;
/** ★How far the look goes: posts timed from 90 days ago to a year ahead, at most 2,000 of them. An older or later one is not seen. */
export const SENT_LOOK_BACK_DAYS = 90;
export const SENT_LOOK_AHEAD_DAYS = 366;
export const SENT_PAGES = 10;

/**
 * Whether the calendar already holds a live WordPress post of this draft: what a lost reply leaves behind when this tab has no record of it (closed, another tab or device). A cancelled
 * or wholly failed plan does not count. "unread": it could not be read to the end.
 */
export async function wordpressSent(draftId: string, now = Date.now()): Promise<"found" | "none" | "unread"> {
  const from = new Date(now - SENT_LOOK_BACK_DAYS * DAY);
  const to = new Date(now + SENT_LOOK_AHEAD_DAYS * DAY);
  let cursor: string | undefined;
  try {
    for (let page = 0; page < SENT_PAGES; page++) {
      const r = await within(scheduler.listPlans({ from, to, limit: 200, ...(cursor ? { cursor } : {}) }), SITE_READ_LIMIT_MS);
      if (r.plans.some((p) => p.source.sourceRef === draftId && p.status !== "cancelled" && p.status !== "failed_all" && p.channels.some((c) => c.channel === "wordpress"))) return "found";
      if (!r.nextCursor) return "none";
      cursor = r.nextCursor;
    }
    return "unread";
  } catch {
    return "unread";
  }
}
