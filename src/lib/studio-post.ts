import { ApiError } from "@/lib/api";
import { studioApi, type CreativeView } from "@/lib/api/creative-studio";
import { scheduler } from "@/lib/scheduler/client";
import type { CommitPlanResponse, PlanDetailResponse, ScheduledItemDto, ScheduledItemStatus } from "@/lib/scheduler/types";
import type { PostAttempt } from "@/lib/studio-easy";
import { readyVersions, sizeRows } from "@/lib/studio-publish";

/** Scheduling one finished picture from the simple Make page, never twice. Used by the one post and by several (one call per picture). */

export interface Committed {
  went: Went;
  end: "scheduled" | "published" | "failed" | "skipped" | "needs_action";
}

/** The only states in which a post is still on its way. */
const LIVE: ScheduledItemStatus[] = ["queued", "awaiting_retry", "ready", "in_flight"];
export type Sent = PostAttempt["bodies"][number];
/** What is really held by the scheduler for this picture. */
export interface Went {
  channel: string;
  text: string;
  at: string;
  timezone: string;
  versionId?: string;
}
export const wentOf = ({ body, versionId }: Sent): Went => ({ channel: body.channels[0]!.channel, text: String(body.channels[0]!.payload.text ?? ""), at: body.canonicalScheduledAtUtc, timezone: body.timezone, versionId });

/**
 * Every plan of this picture, on whatever device it was scheduled: each commit is tagged `meta.studio.finalId` and the api gives `meta` back. Read to the end or not at all:
 * a plan missed here could be live, so a list too long to finish throws.
 */
async function plansOf(finalId: string): Promise<PlanDetailResponse[]> {
  const day = 86_400_000;
  const from = new Date(Date.now() - 400 * day);
  const to = new Date(Date.now() + 800 * day);
  const ids: string[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 25; page++) {
    const r = await scheduler.listPlans({ from, to, limit: 200, ...(cursor ? { cursor } : {}) });
    ids.push(...r.plans.filter((p) => (p.meta?.studio as { finalId?: string } | undefined)?.finalId === finalId).map((p) => p._id));
    cursor = r.nextCursor ?? undefined;
    if (!cursor) return Promise.all(ids.map((id) => scheduler.getPlan(id)));
  }
  throw new Error("unconfirmed");
}

/** Only the api's own "no" proves nothing was planned: a 5xx, a timeout or a lost answer may have been taken. */
export const refused = (e: unknown): boolean => e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 408;

/**
 * One post per picture, over reloads and devices. The key holds the picture and the attempt, and the attempt moves only once the earlier post is KNOWN not to be going
 * out (a refusal made nothing, so its key is free). A repeat answers with the first commit even when that post has since been cancelled or has failed, so the items are
 * read before anything is called scheduled. Returns what really went under the key and where it stands.
 */
export async function commitPost({ finalId, next, read, keep }: { finalId: string; next: Sent; read: () => PostAttempt; keep: (p: PostAttempt) => void }): Promise<Committed> {
  for (let turn = 0; turn < 5; turn++) {
    const { attempt, bodies } = read();
    const key = `studio-easy-${finalId}-${attempt}`;
    const known = bodies.some((b) => JSON.stringify(b.body) === JSON.stringify(next.body));
    keep({ finalId: finalId, attempt, bodies: known ? bodies : [...bodies, next].slice(-5) });
    let sent = next;
    let made: CommitPlanResponse | undefined;
    try {
      made = await scheduler.commitPlan(next.body, { idempotencyKey: key });
    } catch (e) {
      if (e instanceof ApiError && e.code === "IDEMPOTENCY_KEY_REUSED") {
        // This key already made a post, from something sent earlier: that one is asked for again.
        for (const earlier of bodies) {
          made = await scheduler.commitPlan(earlier.body, { idempotencyKey: key }).catch(() => undefined);
          if (made) {
            sent = earlier;
            break;
          }
        }
        if (!made) {
          // Sent from another device, or longer ago than this browser remembers: the scheduler is asked what it holds for this picture.
          const found = await settled({ finalId, next, read, keep });
          if (found) return found;
          continue;
        }
      } else {
        if (refused(e) && !(e instanceof ApiError && e.status === 409) && !known) keep({ finalId: finalId, attempt, bodies });
        throw e;
      }
    }
    // A read that fails is not "scheduled": it ends as unconfirmed, and the next press asks again under the same key.
    const items = await Promise.all(made.scheduledItemIds.map((id) => scheduler.getItem(id))).catch(() => {
      throw new Error("unconfirmed");
    });
    const states = items.map((i) => i.item.status);
    if (states.length === 0) throw new Error("unconfirmed");
    if (states.some((s) => LIVE.includes(s))) return { went: wentOf(sent), end: "scheduled" };
    if (states.includes("published")) return { went: wentOf(sent), end: "published" };
    // Nothing of it is going out: the next attempt is a new post.
    keep({ finalId: finalId, attempt: attempt + 1, bodies: [] });
    const stopped = (["needs_action", "failed", "skipped"] as const).find((s) => states.includes(s));
    if (stopped) return { went: wentOf(sent), end: stopped };
  }
  throw new Error("unconfirmed");
}

/**
 * The key is taken by a post this browser cannot repeat. A live or published one is the answer. When every one is dead the next attempt is opened (null). ★Anything that
 * can't be read, including a key that is taken with no plan found, throws: it ends as unconfirmed, and never as a second post.
 */
async function settled({ finalId, next, read, keep }: { finalId: string; next: Sent; read: () => PostAttempt; keep: (p: PostAttempt) => void }): Promise<Committed | null> {
  const held = await plansOf(finalId).catch(() => {
    throw new Error("unconfirmed");
  });
  if (held.length === 0 || held.some((h) => h.items.length === 0 && h.plan.status !== "cancelled")) throw new Error("unconfirmed");
  const rows = held.flatMap(({ plan: p, items }) => items.map((item: ScheduledItemDto) => ({ p, item })));
  const answer = (r: (typeof rows)[number]): Went => ({
    channel: r.item.channel,
    text: r.item.payload.text ?? "",
    at: r.item.scheduledAtUtc,
    timezone: r.p.timezone,
    versionId: (r.p.meta?.studio as { versionId?: string } | undefined)?.versionId,
  });
  const live = rows.find((r) => LIVE.includes(r.item.status));
  if (live) return { went: answer(live), end: "scheduled" };
  const out = rows.find((r) => r.item.status === "published");
  if (out) return { went: answer(out), end: "published" };
  keep({ finalId: finalId, attempt: read().attempt + 1, bodies: [] });
  for (const s of ["needs_action", "failed", "skipped"] as const) {
    const r = rows.find((x) => x.item.status === s);
    if (r) return { went: { ...wentOf(next), ...answer(r) }, end: s };
  }
  return null;
}

/** Free and repeatable: the channel's size that needs nothing more, then its published copy and the caption. */
export async function preparePost(view: CreativeView, finalId: string, channel: string) {
  const { placements } = await studioApi.placements([channel], view.brief.format, finalId);
  const rows = sizeRows(placements, view.versions.filter((v) => v.finalId === finalId));
  const row = rows.find((r) => r.state === "ready" && r.placement.format === view.brief.format);
  if (!row) return { version: null, media: [], caption: "" };
  const ticked = new Set([row.placement.key]);
  const rendered = row.version ? [] : (await studioApi.renderVersions(view.id, finalId, [row.placement.key])).versions;
  const version = readyVersions(rows, ticked, rendered)[0] ?? null;
  if (!version) return { version: null, media: [], caption: "" };
  const h = await studioApi.handoffOrganic(view.id, [version.id]);
  return { version, media: h.media, caption: h.caption.text };
}
